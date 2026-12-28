import type { RecoveryScheduler } from '../domain/recovery-control';
import type { SqlDatabase } from '../infrastructure/bot-database';

export type JobName =
  | 'fast-recovery'
  | 'notices'
  | 'sheets-copy'
  | 'sheets-check'
  | 'plex'
  | 'arrivals'
  | 'plex-check'
  | 'series'
  | 'guard'
  | 'recap'
  | 'statistics'
  | 'radar'
  | 'new-episodes'
  | 'sagas'
  | 'backup';
export interface AlarmStorage {
  sql: SqlDatabase;
  setAlarm(time: number): Promise<void>;
  deleteAlarm(): Promise<void>;
}

export const FAST_RECOVERY_MS = 30_000;
export const PLEX_CHECK_MS = 5 * 60_000;

/** Un Durable Object ha una sola sveglia: qui la condividono più lavori, anche dopo un riavvio. */
export class AlarmJobs implements RecoveryScheduler {
  constructor(
    private readonly storage: AlarmStorage,
    private readonly now = Date.now
  ) {
    storage.sql.exec('CREATE TABLE IF NOT EXISTS bot_jobs (name TEXT PRIMARY KEY, due INTEGER)');
  }

  /** Un lavoro già in attesa non viene rimandato né riscritto; uno rimasto indietro sì. */
  async schedule(name: JobName, due: number): Promise<void> {
    const [waiting] = this.storage.sql
      .exec('SELECT due FROM bot_jobs WHERE name = ?', name)
      .toArray();
    if (typeof waiting?.due === 'number' && waiting.due <= due && waiting.due > this.now()) {
      return;
    }
    this.storage.sql.exec(
      'INSERT INTO bot_jobs (name, due) VALUES (?, ?) ON CONFLICT (name) DO UPDATE SET due = min(due, excluded.due)',
      name,
      due
    );
    await this.arm();
  }

  async cancel(name: JobName): Promise<void> {
    this.storage.sql.exec('DELETE FROM bot_jobs WHERE name = ?', name);
    await this.arm();
  }

  /**
   * Toglie dall'elenco il lavoro scaduto da più tempo: chi si ripete deve riprogrammarsi. Uno solo
   * per sveglia, perché ogni esecuzione ha le proprie 50 chiamate verso l'esterno.
   */
  async takeNext(): Promise<JobName | undefined> {
    const [taken] = this.storage.sql
      .exec(
        'DELETE FROM bot_jobs WHERE name = (SELECT name FROM bot_jobs WHERE due <= ? ORDER BY due, name LIMIT 1) RETURNING name',
        this.now()
      )
      .toArray();
    await this.arm();
    return taken?.name as JobName | undefined;
  }

  async setEnabled(enabled: boolean): Promise<void> {
    await (enabled
      ? this.schedule('fast-recovery', this.now() + FAST_RECOVERY_MS)
      : this.cancel('fast-recovery'));
  }

  async kick(): Promise<void> {
    await this.schedule('fast-recovery', this.now());
  }

  /** Allinea la sveglia al primo lavoro in attesa. */
  async arm(): Promise<void> {
    const [next] = this.storage.sql.exec('SELECT min(due) AS due FROM bot_jobs').toArray();
    if (typeof next?.due === 'number') {
      await this.storage.setAlarm(next.due);
    } else {
      await this.storage.deleteAlarm();
    }
  }
}
