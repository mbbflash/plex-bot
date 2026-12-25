/** Solo ciò che il bot usa del runtime Cloudflare; il pacchetto completo sostituirebbe i tipi Node. */
declare module 'cloudflare:workers' {
  export interface DurableObjectStorage {
    sql: {
      exec(query: string, ...values: (string | number)[]): { toArray(): Record<string, unknown>[] };
    };
    setAlarm(time: number): Promise<void>;
    deleteAlarm(): Promise<void>;
  }
  export interface DurableObjectState {
    storage: DurableObjectStorage;
    blockConcurrencyWhile<Value>(work: () => Promise<Value>): Promise<Value>;
  }
  export abstract class DurableObject<Env = unknown> {
    protected ctx: DurableObjectState;
    protected env: Env;
    constructor(ctx: DurableObjectState, env: Env);
  }
}
