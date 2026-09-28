import { AvailabilityResult, plexCheckOptions } from '../domain/plex-availability';
import { CardView, seasonCard, seasonPicker, seriesCard } from './series-card-view';
import { isMessageNotModified } from './telegram-messages';
import type { ResolvedDependencies, TelegramApi } from './types';

type CardDependencies = Pick<ResolvedDependencies, 'api' | 'plex' | 'metadata'>;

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
  await present(dependencies.api, target, seriesCard(target.imdbId, availability));
};

/** Mostra la scheda di una stagione con la copertura Plex corrente. */
export const showSeasonCard = async (
  dependencies: CardDependencies,
  target: CardTarget & { imdbId: string; season: number }
): Promise<void> => {
  const availability = await check(dependencies, target.imdbId);
  await present(dependencies.api, target, seasonCard(target.imdbId, target.season, availability));
};

/** Mostra la griglia neutra delle stagioni, senza interrogare Plex. */
export const showSeasonPicker = async (
  dependencies: CardDependencies,
  target: CardTarget & { imdbId: string }
): Promise<void> => {
  await present(dependencies.api, target, seasonPicker(target.imdbId));
};
