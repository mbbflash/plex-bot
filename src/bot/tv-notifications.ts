import { randomUUID } from 'node:crypto';
import { validNotifications, type TvNotification } from '../domain/tv-state';
import type { ResolvedDependencies } from './types';
export const notification = (chat: number, text: string): TvNotification => ({
  id: randomUUID(),
  chat,
  text,
  attempts: 0,
  retryAt: 0,
  delivered: false,
});
export const notificationEvents = (cell?: string): TvNotification[] => {
  const events = cell ? JSON.parse(cell) : [];
  if (!validNotifications(events)) {
    throw new Error('Invalid notification events');
  }
  return events;
};
/** Persist attempt before Telegram, then outcome. An unknown send may be repeated. */
export const deliverTvEvents = async (
  deps: ResolvedDependencies,
  target: {
    events: TvNotification[];
    save: () => Promise<void>;
    onBlocked?: () => void;
    deadline?: number;
  }
) => {
  const { events, save, onBlocked, deadline = Date.now() + 10_000 } = target;
  for (const event of events
    .filter((item) => !item.delivered && !item.failed && item.retryAt <= Date.now())
    .slice(0, 5)) {
    if (Date.now() >= deadline) {
      break;
    }
    if (event.attempts >= 5) {
      event.failed = true;
      await save();
      continue;
    }
    event.attempts++;
    event.retryAt = Date.now() + Math.min(8, 2 ** (event.attempts - 1)) * 60_000;
    await save();
    try {
      await deps.api.sendMessage(event.chat, event.text, {
        ...(event.completion
          ? {
              reply_markup: {
                inline_keyboard: [
                  [{ text: '🔎 Fai una nuova richiesta', callback_data: 'start:new' }],
                ],
              },
            }
          : {}),
        link_preview_options: {
          is_disabled: true,
        },
      });
      event.delivered = true;
    } catch (error) {
      const code = (
        error as {
          error_code?: number;
        }
      ).error_code;
      if (code === 403) {
        event.failed = true;
        onBlocked?.();
      } else if (event.attempts >= 5) {
        event.failed = true;
      }
    }
    await save();
  }
};
