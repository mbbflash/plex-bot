import type { Bot } from 'grammy';
import type { RequestStore } from '../infrastructure/sheet-request-store';

/** Porzione delle API grammY consumata dagli handler. */
export type TelegramApi = Bot['api'];

/** Dipendenze condivise, esplicite e sostituibili dei flussi Telegram. */
export interface HandlerDependencies {
  api: TelegramApi;
  store: RequestStore;
  logChannel: string;
  timeFormat: string;
}
