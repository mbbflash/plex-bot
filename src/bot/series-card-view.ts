import type { InlineKeyboardButton, InlineKeyboardMarkup } from 'grammy/types';
import { formatItalianImdbUrl } from '../domain/imdb-identity';
import type { AvailabilityResult } from '../domain/plex-availability';
import { formatEpisodeCode, formatEpisodeNumber, formatSeason } from '../domain/episode-code';
import { formatUploadDate, latestRegularSeason } from '../domain/plex-format';
import {
  formatMissingEpisodes,
  formatSeasonLine,
  latestUpload,
  seasonLatestUpload,
  neutralSeasonGrid,
  seasonGrid,
  SeriesAction,
  seriesActions,
  seasonState,
} from '../domain/series-overview';
import { newRequestKeyboard } from './templates';

/** Testo e tastiera di una scheda, pronti per essere inviati o sostituiti in un messaggio. */
export interface CardView {
  text: string;
  replyMarkup: InlineKeyboardMarkup;
}

const GRID_COLUMNS = 3;

// Callback della navigazione: restano entro 64 byte anche con ID e stagioni molto lunghi.
export const callbacks = {
  seriesCard: (imdbId: string) => `sc:${imdbId}`,
  seriesCardBack: (imdbId: string) => `sc:${imdbId}:back`,
  seasonPicker: (imdbId: string) => `sc:${imdbId}:pick`,
  seasonCard: (imdbId: string, season: number) => `ss:${imdbId}:${season}`,
  wholeSeries: (imdbId: string) => `series:${imdbId}`,
  seasonRequest: (imdbId: string, season: number) => `series-season:${imdbId}:${season}`,
  otherSeason: (imdbId: string) => `season:start:${imdbId}`,
};

const button = (text: string, callbackData: string): InlineKeyboardButton => ({
  text,
  callback_data: callbackData,
});

const rows = (buttons: InlineKeyboardButton[]): InlineKeyboardButton[][] =>
  Array.from({ length: Math.ceil(buttons.length / GRID_COLUMNS) }, (_, index) =>
    buttons.slice(index * GRID_COLUMNS, (index + 1) * GRID_COLUMNS)
  );

const actionLabel = (action: SeriesAction): string => {
  if (action.kind === 'latest') {
    const code = formatSeason(action.state.season);
    return action.state.kind === 'present' && action.state.missing.length > 0
      ? `⚠️ Mancano episodi di ${code}`
      : `🔄 È uscito un nuovo episodio di ${code}`;
  }
  const code = formatSeason(action.season);
  if (action.kind === 'missing') {
    return `⚠️ Mancano episodi di ${code}`;
  }
  return action.kind === 'absent' ? `📥 Richiedi la ${code}` : `🆕 Richiedi la ${code}`;
};

const actionSeason = (action: SeriesAction): number =>
  action.kind === 'latest' ? action.state.season : action.season;

/** Righe di stato delle stagioni della finestra, fino all'ultima presente. */
const presentSummary = (result: AvailabilityResult): string => {
  const latest = latestRegularSeason(result);
  if (latest === undefined) {
    return '📺 Questa serie è già su Plex, ma contiene soltanto speciali.';
  }
  const seasons = seasonGrid(result).filter((season) => season <= latest);
  const lines = seasons.map((season) => `   ${formatSeasonLine(seasonState(result, season))}`);
  const older = seasons[0] - 1;
  const upload = latestUpload(result);
  return [
    '📺 Questa serie è già su Plex:',
    ...lines,
    ...(older > 0 ? [`   …e altre ${older} stagioni`] : []),
    ...(upload
      ? [
          '',
          `🕒 Ultimo episodio caricato: ${formatEpisodeCode(upload.season, upload.episode)}, ${formatUploadDate(upload.addedAt)}`,
        ]
      : []),
  ].join('\n');
};

// Nel testo cosa c'è, nei pulsanti solo cosa si può fare: ogni azione inoltra una stagione.
const presentSeriesCard = (imdbId: string, result: AvailabilityResult): CardView => ({
  text: `${presentSummary(result)}\n\n${formatItalianImdbUrl(imdbId)}\n\nCosa ti serve?`,
  replyMarkup: {
    inline_keyboard: [
      ...seriesActions(result).map((action) => [
        button(actionLabel(action), callbacks.seasonRequest(imdbId, actionSeason(action))),
      ]),
      [button('✏️ Altra stagione', callbacks.otherSeason(imdbId))],
      ...newRequestKeyboard.reply_markup.inline_keyboard,
    ],
  },
});

/** Scheda Plex della serie: cosa c'è su Plex e cosa si può chiedere. */
export const seriesCard = (imdbId: string, result: AvailabilityResult): CardView => {
  if (result.status === 'present') {
    return presentSeriesCard(imdbId, result);
  }
  const summary =
    result.status === 'absent'
      ? '📭 Questa serie non è ancora su Plex.'
      : "🟠 In questo momento non riesco a verificare cosa c'è su Plex, ma puoi comunque fare la richiesta.";
  return {
    text: `${summary}\n\n${formatItalianImdbUrl(imdbId)}\n\nCosa vuoi richiedere?`,
    replyMarkup: {
      inline_keyboard: [
        [button('✅ Richiedi tutta la serie', callbacks.wholeSeries(imdbId))],
        [button('📺 Solo una stagione', callbacks.seasonPicker(imdbId))],
      ],
    },
  };
};

/** Griglia neutra per una serie assente o non verificabile. */
export const seasonPicker = (imdbId: string): CardView => ({
  text: `Quale stagione vuoi richiedere?\n\n${formatItalianImdbUrl(imdbId)}`,
  replyMarkup: {
    inline_keyboard: [
      ...rows(
        neutralSeasonGrid().map((season) =>
          button(formatSeason(season), callbacks.seasonCard(imdbId, season))
        )
      ),
      [button('✏️ Altra stagione', callbacks.otherSeason(imdbId))],
      [button('⬅️ Indietro', callbacks.seriesCardBack(imdbId))],
    ],
  },
});

const seasonDetails = (
  result: AvailabilityResult,
  season: number
): { line: string; action: string } => {
  const code = formatSeason(season);
  const plain = `✅ Richiedi ${code}`;
  if (result.status === 'unknown') {
    return {
      line: `Non riesco a verificare ${code} su Plex in questo momento, ma puoi comunque richiederla.`,
      action: plain,
    };
  }
  const state = seasonState(result, season);
  if (state.kind === 'absent') {
    return { line: `${code} non è ancora su Plex.`, action: plain };
  }
  if (state.kind === 'unnumbered') {
    return {
      line: `${code} è su Plex, ma non riesco a leggere la numerazione degli episodi.`,
      action: plain,
    };
  }
  const upload = seasonLatestUpload(result, season);
  const uploaded = upload
    ? `\n${formatEpisodeNumber(upload.episode)} caricato ${formatUploadDate(upload.addedAt)}.`
    : '';
  if (state.missing.length > 0) {
    const verb = state.missing.length === 1 ? 'manca' : 'mancano';
    return {
      line: `${code} su Plex arriva fino a ${formatEpisodeNumber(state.latest)}, ma ${verb}: ${formatMissingEpisodes(state.missing)}.${uploaded}`,
      action: `✅ Richiedi gli episodi mancanti di ${code}`,
    };
  }
  return {
    line: `${code} su Plex: episodi da E01 a ${formatEpisodeNumber(state.latest)}, nessuno mancante.${uploaded}\nÈ uscito un nuovo episodio?`,
    action: `✅ Sì, richiedi i nuovi episodi di ${code}`,
  };
};

/** Scheda della stagione: spiega cosa c'è su Plex e offre una sola conferma. */
export const seasonCard = (
  imdbId: string,
  season: number,
  result: AvailabilityResult
): CardView => {
  const { line, action } = seasonDetails(result, season);
  return {
    text: `📺 ${line}\n\n${formatItalianImdbUrl(imdbId)}`,
    replyMarkup: {
      inline_keyboard: [
        [button(action, callbacks.seasonRequest(imdbId, season))],
        [button('⬅️ Indietro', callbacks.seriesCardBack(imdbId))],
      ],
    },
  };
};
