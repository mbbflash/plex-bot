import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import type { Api } from 'grammy';
import type { WebhookInfo } from 'grammy/types';
import { assert } from './checks';
import type { Call } from './database-rehearsal';
import { differences, keepBlocks } from './database-source';
import type { SavedTables } from '../src/cloudflare/maintenance';

/** Ignorato da Git come ogni `.env.*`: contiene l'indirizzo del server precedente. */
export const previousFile = '.env.production.previous-webhook.json';

export interface PreviousWebhook {
  bot: number;
  url: string;
  max_connections: number;
  allowed_updates: NonNullable<WebhookInfo['allowed_updates']>;
}

/** I valori mancanti si scrivono per esteso: Telegram altrimenti terrebbe quelli del bot nuovo. */
export const previousWebhook = (bot: number, info: WebhookInfo): PreviousWebhook => {
  assert(
    !info.has_custom_certificate,
    'The previous server uses its own certificate, which Telegram does not return: going back would not work'
  );
  return {
    bot,
    url: info.url ?? '',
    max_connections: info.max_connections ?? 40,
    allowed_updates: info.allowed_updates ?? [],
  };
};

export const savePrevious = (previous: PreviousWebhook, file = previousFile) => {
  if (existsSync(file)) {
    const { url } = JSON.parse(readFileSync(file, 'utf8')) as PreviousWebhook;
    assert(
      url === previous.url,
      `${file} holds a different server; if you did not change it renew the bot token, otherwise move the file away`
    );
  }
  writeFileSync(file, JSON.stringify(previous, null, 2), { mode: 0o600 });
};

export const readPrevious = (bot: number, file = previousFile): PreviousWebhook => {
  assert(existsSync(file), `Missing ${file}: there is no previous server to go back to`);
  const previous = JSON.parse(readFileSync(file, 'utf8')) as PreviousWebhook;
  assert(previous.bot === bot, `${file} belongs to another Telegram bot`);
  return previous;
};

export const restorePrevious = (api: Api, previous: PreviousWebhook, secret: string) =>
  api.setWebhook(previous.url, {
    max_connections: previous.max_connections,
    allowed_updates: previous.allowed_updates,
    ...(secret && { secret_token: secret }),
  });

/** Il database deve essere pronto e identico al foglio di partenza, letto adesso. */
export const checkData = async (call: Call, source?: SavedTables) => {
  const { jurisdiction, asleep, rows, tables } = await call({ action: 'export' });
  assert(jurisdiction === 'eu', 'Cloudflare does not confirm that the data is in the EU');
  assert(asleep, 'The published bot is not waiting; publish it again before moving the webhook');
  assert(tables, 'The bot did not return its data');
  if (source) {
    const different = differences(keepBlocks(source, tables).tables, tables);
    assert(
      !different.length,
      `The previous bot changed ${different.join(', ')} after the import; stop it, then import again`
    );
  }
  return { rows, comparedWithSpreadsheet: Boolean(source) };
};
