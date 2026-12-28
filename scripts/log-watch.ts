import { once } from 'node:events';
import { setTimeout as wait } from 'node:timers/promises';
import { tailWorker } from './cloudflare-cli';
import { createEventReader, deliveries, isFailure } from './cpu-report';

/** Quanto impiega Cloudflare ad aprire i log e a consegnare gli ultimi. */
const SETTLE_MS = 15_000;

export interface LogCount {
  executions: number;
  errors: number;
  /** Richieste consegnate nel canale. */
  delivered: number;
  /** Falso se i log si sono interrotti o sono vuoti: zero errori non vorrebbe dire nulla. */
  complete: boolean;
  /** Perché non sono completi. */
  gap?: string;
}

/** Conta gli errori nei log di Cloudflare mentre il bot lavora. Non ne conserva il testo. */
export const watchLogs = async (accountId: string, worker: string, settleMs = SETTLE_MS) => {
  let [executions, errors, delivered, readable] = [0, 0, 0, true];
  const tail = tailWorker(accountId, worker);
  const closed = once(tail, 'exit');
  const read = createEventReader((event) => {
    executions += 1;
    errors += isFailure(event) ? 1 : 0;
    delivered += deliveries(event);
  });
  tail.stdout.setEncoding('utf8').on('data', (chunk: string) => {
    try {
      read(chunk);
    } catch {
      // L'errore di JSON.parse riporterebbe una parte del log.
      readable = false;
    }
  });
  await wait(settleMs);
  return async (): Promise<LogCount> => {
    await wait(settleMs);
    const running = tail.exitCode === null && tail.signalCode === null;
    tail.kill('SIGINT');
    await Promise.race([closed, wait(settleMs, undefined, { ref: false })]);
    tail.kill('SIGKILL');
    tail.stdout.destroy();
    const gap = !running
      ? 'lettura interrotta'
      : !readable
        ? 'un evento illeggibile'
        : executions
          ? undefined
          : 'nessun evento';
    return { executions, errors, delivered, complete: !gap, ...(gap && { gap }) };
  };
};

export const logLine = ({ executions, errors, complete, gap }: LogCount): string =>
  complete
    ? `${errors ? '❌' : '✅'} Errori nei log di Cloudflare; ${errors} su ${executions} esecuzioni`
    : `❌ Log di Cloudflare non letti per intero, ${gap} dopo ${executions} esecuzioni; rilancia questo controllo`;
