import type { Saga } from '../domain/sagas';
import type { SqlDatabase } from './bot-database';

/** Un controllo chiesto e non ancora finito. */
export interface SagasRun {
  message: number;
  failures: number;
}

export interface SagasResult {
  message: number;
  /** Il giorno del controllo, in Italia. */
  day: string;
  sagas: Saga[];
}

/** Tre righe intere: una per titolo consumerebbe la quota gratuita di scritture. */
export class SqlSagas {
  constructor(private readonly sql: SqlDatabase) {
    sql.exec('CREATE TABLE IF NOT EXISTS bot_sagas (name TEXT PRIMARY KEY, value TEXT)');
  }

  get run(): SagasRun | undefined {
    return this.get<SagasRun>('run');
  }

  set run(run: SagasRun | undefined) {
    this.set('run', run);
  }

  get result(): SagasResult | undefined {
    return this.get<SagasResult>('result');
  }

  set result(result: SagasResult) {
    this.set('result', result);
  }

  /** Titoli e saghe che non interessano; restano fuori anche dai controlli successivi. */
  hidden(): Set<string> {
    return new Set(this.get<string[]>('hidden'));
  }

  hide(id: string, hidden: boolean): void {
    const others = [...this.hidden()].filter((item) => item !== id);
    this.set('hidden', hidden ? [...others, id] : others);
  }

  private get<Value>(name: string): Value | undefined {
    const [row] = this.sql.exec('SELECT value FROM bot_sagas WHERE name = ?', name).toArray();
    return row && ((JSON.parse(String(row.value)) as Value | null) ?? undefined);
  }

  private set(name: string, value: unknown): void {
    this.sql.exec(
      'INSERT OR REPLACE INTO bot_sagas (name, value) VALUES (?, ?)',
      name,
      JSON.stringify(value ?? null)
    );
  }
}
