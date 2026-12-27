/** Un controllo non superato: il messaggio è scritto da noi e si può mostrare. */
export class CheckFailure extends Error {}

export function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new CheckFailure(message);
  }
}
