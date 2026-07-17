import type { Bot } from 'grammy';
import type { RequestStore } from '../infrastructure/sheet-request-store';

export type TelegramApi = Bot['api'];

export interface HandlerDependencies {
  api: TelegramApi;
  store: RequestStore;
  logChannel: string;
  timeFormat: string;
}
