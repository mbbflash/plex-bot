import { AsyncLocalStorage } from 'node:async_hooks';
import { serializeSheetMutation } from '../domain/serial-queue';

type Reads = WeakMap<object, Map<string, Promise<unknown>>>;
const scopes = new AsyncLocalStorage<Reads>();

/** Never retained across bot updates; only used while the single writer owns an operation. */
export const withSheetReadScope = <Value>(work: () => Promise<Value>): Promise<Value> =>
  scopes.getStore() ? work() : scopes.run(new WeakMap(), work);

export const readSheetValue = <Value>(
  doc: object,
  key: string,
  load: () => Promise<Value>
): Promise<Value> => {
  const scope = scopes.getStore();
  if (!scope) {
    return load();
  }
  let reads = scope.get(doc);
  if (!reads) {
    reads = new Map();
    scope.set(doc, reads);
  }
  const existing = reads.get(key);
  if (existing) {
    return existing as Promise<Value>;
  }
  const promise = load().catch((error: unknown) => {
    reads.delete(key);
    throw error;
  });
  reads.set(key, promise);
  return promise;
};

export const invalidateSheetReads = (doc: object, key?: string): void => {
  const scope = scopes.getStore();
  if (key) {
    scope?.get(doc)?.delete(key);
  } else {
    scope?.delete(doc);
  }
};

export const mutateSheets = <Value>(doc: object, work: () => Promise<Value>): Promise<Value> =>
  serializeSheetMutation(async () => {
    try {
      return await work();
    } catch (error) {
      invalidateSheetReads(doc);
      throw error;
    }
  });
