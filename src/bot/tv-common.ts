import { randomUUID } from 'node:crypto';
import type { InlineKeyboardButton } from 'grammy/types';
import { validateTvState, type TvContext, type TvState, type TvTable } from '../domain/tv-state';
import type { ResolvedDependencies } from './types';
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
  validateTvState(state);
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
