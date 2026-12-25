import type { RecoveryScheduler } from '../domain/recovery-control';
import type { SqlDatabase } from '../infrastructure/sql-document';

export type JobName = 'fast-recovery' | 'sheets-copy';
export interface AlarmStorage {
  sql: SqlDatabase;
  setAlarm(time: number): Promise<void>;
  deleteAlarm(): Promise<void>;
}

export const FAST_RECOVERY_MS = 30_000;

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

  /** Toglie dall'elenco i lavori scaduti: chi si ripete deve riprogrammarsi. */
  async takeDue(): Promise<JobName[]> {
    const names = this.storage.sql
      .exec('DELETE FROM bot_jobs WHERE due <= ? RETURNING name', this.now())
      .toArray()
      .map((row) => row.name as JobName);
    await this.arm();
    return names;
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
