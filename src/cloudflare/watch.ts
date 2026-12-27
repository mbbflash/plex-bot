import type { SqlDatabase } from '../infrastructure/bot-database';

const HOUR_MS = 3_600_000;
const REMIND_MS = 24 * HOUR_MS;

export type Problem = 'delivery' | 'telegram' | 'sheets' | 'plex' | 'backup' | 'watchdog' | 'usage';

/** `wait` è quanto deve durare un problema prima di disturbare qualcuno. */
interface Rule {
  wait: number;
  text: string;
  solved: string;
  /** Solo inizio e fine, ciascuno in un messaggio a sé, con la durata e senza promemoria. */
  transition?: boolean;
}
const problems: Record<Problem, Rule> = {
  delivery: {
    wait: 0,
    text: 'Almeno un messaggio non è partito dopo cinque tentativi. Se riguarda una richiesta, usa /resend',
    solved: 'Non risultano più messaggi non consegnati',
  },
  telegram: {
    // Si controlla ogni 30 minuti: serve vederlo due volte di fila.
    wait: 25 * 60_000,
    text: 'Telegram non riesce a consegnare i messaggi al bot',
    solved: 'Telegram consegna di nuovo i messaggi al bot',
  },
  sheets: {
    wait: 2 * HOUR_MS,
    text: 'Il report su Google Sheets è fermo da almeno due ore',
    solved: 'Il report su Google Sheets è di nuovo aggiornato',
  },
  plex: {
    // Si controlla ogni 5 minuti: un riavvio veloce non deve disturbare.
    wait: 4 * 60_000,
    transition: true,
    text: 'Plex è offline. Il bot non riesce più a collegarsi; può essere spento Plex o il PC che lo ospita, oppure c’è un guasto della linea di casa o di plex.tv. Le richieste arrivano lo stesso, ma senza sapere cosa c’è già',
    solved: 'Plex è tornato online dopo circa',
  },
  backup: {
    wait: 47 * HOUR_MS,
    text: 'Il backup su Google Drive non riesce da due giorni',
    solved: 'Il backup su Google Drive funziona di nuovo',
  },
  watchdog: {
    wait: 6 * HOUR_MS,
    text: 'Lo script Google che controlla il bot non risponde da almeno sei ore',
    solved: 'Lo script Google che controlla il bot risponde di nuovo',
  },
  usage: {
    wait: 6 * HOUR_MS,
    text: 'Da almeno sei ore non riesco a leggere i consumi del piano gratuito; il token di Cloudflare può essere scaduto. Il bot funziona, ma non può avvisare se un limite si avvicina',
    solved: 'Leggo di nuovo i consumi del piano gratuito',
  },
};

interface WatchRow {
  name: Problem;
  /** Inizio del problema; se è risolto e resta solo da dirlo, la durata con il segno meno. */
  since: number;
  /** Ultimo messaggio inviato; 0 se nessuno lo sa ancora. */
  told: number;
}

const counted = (count: number, one: string, many: string) =>
  count ? [`${count} ${count === 1 ? one : many}`] : [];

const duration = (ms: number): string => {
  const minutes = Math.max(1, Math.round(ms / 60_000));
  const hours = Math.floor(minutes / 60);
  return [
    ...counted(Math.floor(hours / 24), 'giorno', 'giorni'),
    ...counted(hours % 24, 'ora', 'ore'),
    ...counted(minutes % 60, 'minuto', 'minuti'),
  ]
    .slice(0, 2)
    .join(' e ');
};

const isTransition = ({ name }: WatchRow) => Boolean(problems[name].transition);
const lasting = (row: WatchRow) => !isTransition(row);

const lines = (title: string, items: string[]) =>
  items.length ? [`${title}\n${items.map((item) => `• ${item}`).join('\n')}`] : [];

/** Ricorda i problemi in corso, anche dopo un riavvio, e decide quando parlarne. */
export class Watch {
  constructor(
    private readonly sql: SqlDatabase,
    private readonly now = Date.now
  ) {
    sql.exec(
      'CREATE TABLE IF NOT EXISTS bot_watch (name TEXT PRIMARY KEY, since INTEGER, told INTEGER)'
    );
  }

  /** `undefined` se non si è potuto controllare, e nulla cambia. `true` se il problema è finito. */
  observe(name: Problem, broken: boolean | undefined): boolean {
    const row = this.rows().find((item) => item.name === name);
    const since = row?.since ?? 0;
    if (broken === undefined || broken === since > 0) {
      return false;
    }
    if (broken) {
      this.sql.exec(
        'INSERT INTO bot_watch (name, since, told) VALUES (?, ?, 0) ON CONFLICT (name) DO UPDATE SET since = excluded.since',
        name,
        this.now()
      );
    } else if (row?.told) {
      this.sql.exec('UPDATE bot_watch SET since = ? WHERE name = ?', since - this.now(), name);
    } else {
      this.sql.exec('DELETE FROM bot_watch WHERE name = ?', name);
    }
    return !broken;
  }

  /** Il messaggio da mandare adesso, se c'è qualcosa di nuovo o da ricordare. */
  message(): string | undefined {
    const { open, solved } = this.news();
    return (
      [
        ...lines(
          '⚠️ Il bot ha un problema',
          open.filter(lasting).map(({ name }) => problems[name].text)
        ),
        ...lines(
          '✅ Problema risolto',
          solved.filter(lasting).map(({ name }) => problems[name].solved)
        ),
        ...open.filter(isTransition).map(({ name }) => `🔴 ${problems[name].text}`),
        ...solved
          .filter(isTransition)
          .map(({ name, since }) => `🟢 ${problems[name].solved} ${duration(-since)}`),
      ].join('\n\n') || undefined
    );
  }

  /** Da chiamare solo dopo aver inviato il messaggio. */
  confirm(): void {
    const { open, solved } = this.news();
    for (const { name } of open) {
      this.sql.exec('UPDATE bot_watch SET told = ? WHERE name = ?', this.now(), name);
    }
    for (const { name } of solved) {
      this.sql.exec('DELETE FROM bot_watch WHERE name = ?', name);
    }
  }

  /** Problemi che nessuno ha ancora potuto leggere nel canale. */
  untold(): string[] {
    return this.news()
      .open.filter(({ told }) => !told)
      .map(({ name }) => problems[name].text);
  }

  private news() {
    const rows = this.rows();
    const now = this.now();
    return {
      open: rows.filter(
        ({ name, since, told }) =>
          since > 0 &&
          now - since >= problems[name].wait &&
          (!told || (!problems[name].transition && now - told >= REMIND_MS))
      ),
      solved: rows.filter(({ since }) => since <= 0),
    };
  }

  private rows(): WatchRow[] {
    return this.sql
      .exec('SELECT name, since, told FROM bot_watch ORDER BY name')
      .toArray()
      .map((row) => ({
        name: row.name as Problem,
        since: Number(row.since),
        told: Number(row.told),
      }))
      .filter(({ name }) => name in problems);
  }
}
