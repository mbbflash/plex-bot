import type { SqlDatabase } from '../infrastructure/bot-database';

const HOUR_MS = 3_600_000;
const REMIND_MS = 24 * HOUR_MS;

export type Problem = 'delivery' | 'telegram' | 'sheets' | 'plex' | 'backup' | 'watchdog';

/** `wait` è quanto deve durare un problema prima di disturbare qualcuno. */
const problems: Record<Problem, { wait: number; text: string; solved: string }> = {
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
    text: 'La copia su Google Sheets è ferma da almeno due ore',
    solved: 'La copia su Google Sheets è di nuovo aggiornata',
  },
  plex: {
    wait: 12 * HOUR_MS,
    text: 'Il bot non raggiunge Plex da almeno 12 ore. Le richieste arrivano, ma senza sapere cosa c’è già',
    solved: 'Il bot raggiunge di nuovo Plex',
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
};

interface WatchRow {
  name: Problem;
  /** Inizio del problema; 0 se è risolto e resta solo da dirlo. */
  since: number;
  /** Ultimo messaggio inviato; 0 se nessuno lo sa ancora. */
  told: number;
}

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

  /** `undefined` quando non si è potuto controllare: lo stato resta quello di prima. */
  observe(name: Problem, broken: boolean | undefined): void {
    const row = this.rows().find((item) => item.name === name);
    if (broken === undefined || broken === Boolean(row?.since)) {
      return;
    }
    if (broken) {
      this.sql.exec(
        'INSERT INTO bot_watch (name, since, told) VALUES (?, ?, 0) ON CONFLICT (name) DO UPDATE SET since = excluded.since',
        name,
        this.now()
      );
    } else if (row?.told) {
      this.sql.exec('UPDATE bot_watch SET since = 0 WHERE name = ?', name);
    } else {
      this.sql.exec('DELETE FROM bot_watch WHERE name = ?', name);
    }
  }

  /** Il messaggio da mandare adesso, se c'è qualcosa di nuovo o da ricordare. */
  message(): string | undefined {
    const { open, solved } = this.news();
    return (
      [
        ...lines(
          '⚠️ Il bot ha un problema',
          open.map(({ name }) => problems[name].text)
        ),
        ...lines(
          '✅ Problema risolto',
          solved.map(({ name }) => problems[name].solved)
        ),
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
          since && now - since >= problems[name].wait && (!told || now - told >= REMIND_MS)
      ),
      solved: rows.filter(({ since }) => !since),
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
