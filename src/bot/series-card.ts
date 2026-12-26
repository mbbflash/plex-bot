import { AvailabilityResult, plexCheckOptions } from '../domain/plex-availability';
import { CardView, seasonCard, seasonPicker, seriesCard } from './series-card-view';
import { isMessageNotModified } from './telegram-messages';
import type { ResolvedDependencies, TelegramApi } from './types';
import { seasonContext, seasonIntent, SeasonContext } from '../domain/season-intent';

type CardDependencies = Pick<ResolvedDependencies, 'api' | 'plex' | 'metadata' | 'store'>;

/** Resolve every actionable season button before exposing the keyboard. */
const persistButtons = async (
  dependencies: CardDependencies,
  chatId: number,
  view: CardView,
  availability: AvailabilityResult
): Promise<CardView> => {
  const contexts: SeasonContext[] = [];
  for (const row of view.replyMarkup.inline_keyboard) {
    for (const button of row) {
      if (!('callback_data' in button)) {
        continue;
      }
      const match = button.callback_data.match(/^series-season:(tt\d{1,10}):(\d{1,4})$/);
      if (!match) {
        continue;
      }
      const context = seasonContext(chatId, seasonIntent(match[1], Number(match[2]), availability));
      contexts.push(context);
      button.callback_data = `sr:${context.token}`;
    }
  }
  if (contexts.length) {
    if (!dependencies.store.saveSeasonContexts) {
      throw new Error('Persistent season contexts unavailable');
    }
    await dependencies.store.saveSeasonContexts(contexts);
  }
  return view;
};

interface CardTarget {
  chatId: number;
  /** Messaggio da modificare; se assente, o se la modifica fallisce, la scheda è un nuovo messaggio. */
  editMessageId?: number;
}

const present = async (
  api: TelegramApi,
  { chatId, editMessageId }: CardTarget,
  view: CardView
): Promise<void> => {
  const options = { reply_markup: view.replyMarkup };
  if (editMessageId !== undefined) {
    try {
      await api.editMessageText(chatId, editMessageId, view.text, options);
      return;
    } catch (error) {
      if (isMessageNotModified(error)) {
        return;
      }
    }
  }
  await api.sendMessage(chatId, view.text, options);
};

const check = (dependencies: CardDependencies, imdbId: string): Promise<AvailabilityResult> =>
  dependencies.plex.find(
    imdbId,
    'series',
    plexCheckOptions(dependencies.metadata, imdbId, 'series')
  );

/** Mostra la scheda Plex della serie, riusando un controllo già eseguito quando disponibile. */
export const showSeriesCard = async (
  dependencies: CardDependencies,
  target: CardTarget & { imdbId: string; availability?: AvailabilityResult }
): Promise<void> => {
  const availability = target.availability ?? (await check(dependencies, target.imdbId));
  const view = await persistButtons(
    dependencies,
    target.chatId,
    seriesCard(target.imdbId, availability),
    availability
  );
  await present(dependencies.api, target, view);
};

/** Mostra la scheda di una stagione con la copertura Plex corrente. */
export const showSeasonCard = async (
  dependencies: CardDependencies,
  target: CardTarget & { imdbId: string; season: number; availability?: AvailabilityResult }
): Promise<void> => {
  const availability = target.availability ?? (await check(dependencies, target.imdbId));
  const view = await persistButtons(
    dependencies,
    target.chatId,
    seasonCard(target.imdbId, target.season, availability),
    availability
  );
  await present(dependencies.api, target, view);
};

/** Mostra la griglia neutra delle stagioni, senza interrogare Plex. */
export const showSeasonPicker = async (
  dependencies: CardDependencies,
  target: CardTarget & { imdbId: string }
): Promise<void> => {
  await present(dependencies.api, target, seasonPicker(target.imdbId));
};
