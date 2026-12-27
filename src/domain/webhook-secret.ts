import { timingSafeEqual } from 'node:crypto';

export const webhookSecretHeader = 'x-telegram-bot-api-secret-token';

/** Alfabeto e lunghezza massima sono quelli di Telegram; il minimo esclude segreti deboli. */
export const validWebhookSecret = (value: string | undefined): value is string =>
  /^[A-Za-z0-9_-]{32,256}$/.test(value ?? '');

/** Chi chiama può scrivere il nome dell'header con maiuscole diverse, quindi va normalizzato. */
export const authenticWebhook = (
  headers: Record<string, string | undefined> | null | undefined,
  secret: string | undefined
): boolean => {
  if (!validWebhookSecret(secret)) {
    return false;
  }
  const received = Object.entries(headers ?? {}).find(
    ([name]) => name.toLowerCase() === webhookSecretHeader
  )?.[1];
  const expected = Buffer.from(secret);
  const actual = Buffer.from(received ?? '');
  return actual.length === expected.length && timingSafeEqual(actual, expected);
};
