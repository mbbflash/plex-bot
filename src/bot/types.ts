import type { Bot } from 'grammy';
import type { RequestStore } from '../infrastructure/sheet-request-store';
import type { PlexAvailability } from '../domain/plex-availability';

export type TelegramApi = Bot['api'];

export interface HandlerDependencies {
  api: TelegramApi;
  store: RequestStore;
  logChannel: string;
  timeFormat: string;
  plex?: PlexAvailability;
}
