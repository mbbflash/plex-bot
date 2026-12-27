import type { SeriesFinding } from '../domain/new-episodes';
import type { SqlDatabase } from './bot-database';
import type { PlexShow } from './plex-shows';

/** TMDB permette di conservare i suoi dati per sei mesi. */
const KEEP_MS = 150 * 86_400_000;

export interface ListedSeries extends SeriesFinding {
  title: string;
  url?: string;
  /** Finita da più di un anno: sta nell'elenco a parte. */
  old?: boolean;
}

/** Un controllo a metà: ogni esecuzione ne fa un pezzo e lo lascia scritto qui. */
export interface NewEpisodesRun {
  message: number;
  /** Assente finché non si è letta la libreria. */
  shows?: PlexShow[];
  total: number;
  found: ListedSeries[];
  failures: number;
  /** L'ultima volta che il messaggio ha mostrato l'avanzamento. */
  shownAt: number;
}

export interface NewEpisodesResult {
  message: number;
  at: number;
  found: ListedSeries[];
}

/** Due righe intere: una per serie consumerebbe la quota gratuita di scritture. */
export class SqlNewEpisodes {
  constructor(private readonly sql: SqlDatabase) {
    sql.exec('CREATE TABLE IF NOT EXISTS bot_new_episodes (name TEXT PRIMARY KEY, value TEXT)');
  }

  get run(): NewEpisodesRun | undefined {
    return this.get<NewEpisodesRun>('run');
  }

  set run(run: NewEpisodesRun | undefined) {
    this.set('run', run);
  }

  get result(): NewEpisodesResult | undefined {
    return this.get<NewEpisodesResult>('result');
  }

  set result(result: NewEpisodesResult | undefined) {
    this.set('result', result);
  }

  forgetOld(now: number): void {
    if (now - (this.result?.at ?? now) > KEEP_MS) {
      this.result = undefined;
    }
  }

  private get<Value>(name: string): Value | undefined {
    const [row] = this.sql
      .exec('SELECT value FROM bot_new_episodes WHERE name = ?', name)
      .toArray();
    return row && (JSON.parse(String(row.value)) as Value);
  }

  private set(name: string, value: unknown): void {
    if (value === undefined) {
      this.sql.exec('DELETE FROM bot_new_episodes WHERE name = ?', name);
      return;
    }
    this.sql.exec(
      'INSERT OR REPLACE INTO bot_new_episodes (name, value) VALUES (?, ?)',
      name,
      JSON.stringify(value)
    );
  }
}
