import { boundedText } from '../infrastructure/bounded-body';
import { globalFetch } from '../infrastructure/global-fetch';

export interface WatchdogConfig {
  url: string;
  secret: string;
  /** Chiave RSA pubblica in base64: il bot può chiudere i backup, non riaprirli. */
  publicKey: string;
}

export type WatchdogMessage =
  | { kind: 'ping' }
  | { kind: 'heartbeat'; problems: string[] }
  | { kind: 'backup'; content: string };

const TIMEOUT_MS = 30_000;
const MAX_ANSWER_BYTES = 10_000;
const scriptUrl =
  /^https:\/\/script\.google\.com\/(?:a\/macros\/[\w.-]+|macros)\/s\/[\w-]{20,}\/exec$/;

/** I tre valori servono insieme; senza, il bot non fa backup e non manda segnali. */
export const watchdogConfig = (
  values: Record<string, string | undefined>
): WatchdogConfig | undefined => {
  const [url, secret, publicKey] = ['WATCHDOG_URL', 'WATCHDOG_SECRET', 'BACKUP_PUBLIC_KEY'].map(
    (name) => values[name]?.trim() ?? ''
  );
  if (!url && !secret && !publicKey) {
    return undefined;
  }
  if (
    !scriptUrl.test(url) ||
    !/^[a-f\d]{64}$/.test(secret) ||
    !/^[A-Za-z\d+/]{300,}={0,2}$/.test(publicKey)
  ) {
    throw new Error(
      'Set WATCHDOG_URL, WATCHDOG_SECRET and BACKUP_PUBLIC_KEY together, or leave all empty'
    );
  }
  return { url, secret, publicKey };
};

/**
 * Parla con lo script Google. Dopo aver lavorato, Google consegna la risposta con un rinvio a un
 * altro suo indirizzo: si segue a mano, così il segreto non può mai finire altrove.
 */
export const callWatchdog = async (
  { url, secret }: Pick<WatchdogConfig, 'url' | 'secret'>,
  message: WatchdogMessage,
  fetcher: typeof fetch = globalFetch
): Promise<void> => {
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  const sent = await fetcher(url, {
    method: 'POST',
    // Senza `application/json` lo script riceve comunque il testo intatto.
    headers: { 'content-type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ ...message, secret }),
    redirect: 'manual',
    signal,
  });
  const location = sent.headers.get('location');
  await sent.body?.cancel();
  if (sent.status !== 302 || !location) {
    throw new Error('Watchdog unavailable');
  }
  const { protocol, host } = new URL(location);
  if (protocol !== 'https:' || host !== 'script.googleusercontent.com') {
    throw new Error('Watchdog unavailable');
  }
  const response = await fetcher(location, { redirect: 'manual', signal });
  const answer = await boundedText(response, MAX_ANSWER_BYTES);
  let ok = false;
  try {
    ok = response.ok && (JSON.parse(answer) as { ok?: unknown }).ok === true;
  } catch {
    // Un errore dello script arriva come pagina HTML.
  }
  if (!ok) {
    throw new Error('Watchdog refused the message');
  }
};
