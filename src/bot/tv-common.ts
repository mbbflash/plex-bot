import { randomUUID } from 'node:crypto';
import type { InlineKeyboardButton, Message } from 'grammy/types';
import { disabledTvCatalog } from '../domain/tv-catalog';
import { parseTvState, type TvContext, type TvState, type TvTable } from '../domain/tv-state';
import { goalsFromCell, goalsCell } from '../domain/episode-goals';
import { isMessageNotModified } from './telegram-messages';
import type { ResolvedDependencies } from './types';
export const tvCatalog = (deps: ResolvedDependencies) => deps.tvCatalog ?? disabledTvCatalog;
export const tvButton = (
  text: string,
  callback_data: string
): InlineKeyboardButton.CallbackButton => {
  if (Buffer.byteLength(callback_data) > 64) {
    throw new Error('TV callback too long');
  }
  return {
    text,
    callback_data,
  };
};
export const tvStates = async (deps: ResolvedDependencies, table: TvTable): Promise<TvState[]> => {
  if (!deps.store.listTvState) {
    throw new Error('TV store unavailable');
  }
  return deps.store.listTvState(table);
};
export const saveTvState = async (deps: ResolvedDependencies, table: TvTable, state: TvState) => {
  if (!deps.store.putTvState) {
    throw new Error('TV store unavailable');
  }
  parseTvState(JSON.stringify(state));
  if (state.kind === 'context') {
    state.goals.forEach((item) => goalsFromCell(goalsCell([item.goal])));
  }
  await deps.store.putTvState(table, state);
};
export const createTvContext = (
  user: number,
  target: {
    chat: number;
    imdb: string;
    season: number;
    mode?: TvContext['mode'];
  }
): TvContext => {
  const { chat, imdb, season, mode = 'request' } = target;
  return {
    version: 2,
    id: randomUUID(),
    kind: 'context',
    user: String(user),
    chat,
    imdb,
    season,
    mode,
    expiresAt: Date.now() + 24 * 60 * 60_000,
    goals: [],
    done: [],
  };
};
export const ownedTvContext = async (
  deps: ResolvedDependencies,
  token: string,
  user: number,
  chat: number
) => {
  const state = (await tvStates(deps, 'series_request_batches')).find((item) => item.id === token);
  return state?.kind === 'context' &&
    state.user === String(user) &&
    state.chat === chat &&
    state.expiresAt > Date.now()
    ? state
    : undefined;
};
export const tvPresent = async (
  deps: ResolvedDependencies,
  target: {
    chat: number;
    text: string;
    keyboard: InlineKeyboardButton[][];
    messageId?: number;
  }
) => {
  const { chat, text, keyboard, messageId } = target;
  const options = {
    reply_markup: {
      inline_keyboard: keyboard,
    },
    link_preview_options: {
      is_disabled: true,
    },
  };
  if (messageId !== undefined) {
    try {
      await deps.api.editMessageText(chat, messageId, text, options);
      return;
    } catch (error) {
      if (isMessageNotModified(error)) {
        return;
      }
    }
  }
  await deps.api.sendMessage(chat, text, options);
};
export const tvPrompt = async (deps: ResolvedDependencies, context: TvContext, text: string) => {
  await saveTvState(deps, 'series_request_batches', context);
  await deps.api.sendMessage(context.chat, `${text}\n\nRif. scelta ${context.id}`, {
    reply_markup: {
      force_reply: true,
    },
    link_preview_options: {
      is_disabled: true,
    },
  });
};
export const replyTvToken = (message: Message): string | undefined =>
  message.reply_to_message?.from?.is_bot !== true
    ? undefined
    : message.reply_to_message?.text?.match(/Rif\. scelta ([0-9a-f-]{36})/)?.[1];
