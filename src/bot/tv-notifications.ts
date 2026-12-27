import { randomUUID } from 'node:crypto';
import type { TvNotification } from '../domain/tv-state';
import { requestNotificationEvents } from '../domain/request-notifications';
import { smallPreview } from './telegram-messages';
import type { HandlerDependencies } from './types';
/** In un gruppo la chat non dice per chi è l'avviso: lo dice `user`. */
export const notification = (chat: number, text: string, user?: string): TvNotification => ({
  id: randomUUID(),
  chat,
  ...(user === undefined ? {} : { user }),
  text,
  attempts: 0,
  retryAt: 0,
  delivered: false,
});
/** Segna l'esito di un invio rifiutato; `true` se Telegram chiede una pausa, che vale per tutti. */
const refused = (event: TvNotification, error: unknown, events: TvNotification[]): boolean => {
  const { error_code: code, parameters } = error as {
    error_code?: number;
    parameters?: { retry_after?: number };
  };
  if (code === 403) {
    event.failed = true;
  }
  if (code !== 429) {
    return false;
  }
  // Non è un tentativo fallito.
  event.attempts--;
  event.retryAt = 0;
  const resume = Date.now() + (parameters?.retry_after ?? 60) * 1000;
  for (const item of events.filter(({ delivered, failed }) => !delivered && !failed)) {
    item.retryAt = Math.max(item.retryAt, resume);
  }
  return true;
};
export const notificationEvents = requestNotificationEvents;
/**
 * Persist attempt before Telegram, then outcome. An unknown send may be repeated.
 * Returns how many messages it tried to send.
 */
export const deliverNotificationEvents = async (
  deps: Pick<HandlerDependencies, 'api' | 'excluded'>,
  target: {
    events: TvNotification[];
    save: () => Promise<void>;
    onBlocked?: () => void;
    deadline?: number;
    limit?: number;
  }
): Promise<number> => {
  let sent = 0;
  const { events, save, onBlocked, deadline = Date.now() + 10_000, limit = 5 } = target;
  for (const event of events
    .filter((item) => !item.delivered && !item.failed && item.retryAt <= Date.now())
    .slice(0, limit)) {
    if (Date.now() >= deadline) {
      break;
    }
    const excluded = await deps.excluded?.(event.user ?? String(event.chat));
    if (event.attempts >= 5 || excluded) {
      event.failed = true;
      if (excluded) {
        onBlocked?.();
      }
      await save();
      continue;
    }
    event.attempts++;
    event.retryAt = Date.now() + Math.min(8, 2 ** (event.attempts - 1)) * 60_000;
    await save();
    sent += 1;
    try {
      await deps.api.sendMessage(event.chat, event.text, {
        ...(event.parseMode
          ? { parse_mode: event.parseMode }
          : {
              link_preview_options: smallPreview(event.imdb),
            }),
        ...(event.buttons
          ? {
              reply_markup: {
                inline_keyboard: event.buttons.map(({ text, callback_data, url }) => [
                  url ? { text, url } : { text, callback_data: callback_data ?? 'start:new' },
                ]),
              },
            }
          : {}),
        ...(event.completion && !event.buttons
          ? {
              reply_markup: {
                inline_keyboard: [
                  [{ text: '🔎 Fai una nuova richiesta', callback_data: 'start:new' }],
                ],
              },
            }
          : {}),
      });
      event.delivered = true;
    } catch (error) {
      if (refused(event, error, events)) {
        await save();
        break;
      }
      if (event.failed) {
        onBlocked?.();
      } else if (event.attempts >= 5) {
        event.failed = true;
      }
    }
    await save();
  }
  return sent;
};

export const deliverTvEvents = deliverNotificationEvents;
