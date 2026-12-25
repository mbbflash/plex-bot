/** Solo ciò che il bot usa del runtime Cloudflare; il pacchetto completo sostituirebbe i tipi Node. */
declare module 'cloudflare:workers' {
  export interface DurableObjectStorage {
    sql: {
      exec(query: string, ...values: (string | number)[]): { toArray(): Record<string, unknown>[] };
    };
    setAlarm(time: number): Promise<void>;
    deleteAlarm(): Promise<void>;
    transactionSync<Value>(work: () => Value): Value;
    /** Punti di ripristino degli ultimi 30 giorni; in locale non esistono. */
    getCurrentBookmark(): Promise<string>;
    getBookmarkForTime(time: number): Promise<string>;
    onNextSessionRestoreBookmark(bookmark: string): Promise<string>;
  }
  export interface DurableObjectState {
    id: { jurisdiction?: string };
    abort(reason?: string): void;
    storage: DurableObjectStorage;
    blockConcurrencyWhile<Value>(work: () => Promise<Value>): Promise<Value>;
  }
  export abstract class DurableObject<Env = unknown> {
    protected ctx: DurableObjectState;
    protected env: Env;
    constructor(ctx: DurableObjectState, env: Env);
  }
}
