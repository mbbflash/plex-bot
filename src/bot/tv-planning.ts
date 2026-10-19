import type { InlineKeyboardButton } from 'grammy/types';
import type { TvContext } from '../domain/tv-state';
import type { ResolvedDependencies } from './types';
import { formatItalianImdbUrl } from '../domain/imdb-identity';
import { formatSeason } from '../domain/episode-code';
import { episodeCoverage, releasedEpisodes, romeDay } from '../domain/tv-catalog';
import { episodeList, newGoal } from '../domain/episode-goals';
import { tvButton, tvPresent, tvCatalog, createTvContext, saveTvState } from './tv-common';
import { checkTv, showTvPicker } from './tv-views';

const back = (imdb: string) => tvButton('Indietro', `tv:home:${imdb}`);
export const showTvSummary = async (
  deps: ResolvedDependencies,
  context: TvContext,
  messageId?: number,
  page = 0
) => {
  await saveTvState(deps, 'series_request_batches', context);
  const lines = context.goals.map(
    (item) => `${formatSeason(item.season)} · ${episodeList(item.goal.episodes)}`
  );
  const language = context.goals.some((item) => item.goal.language === 'it')
    ? 'Audio richiesto: italiano. Va verificato dall’amministratore.'
    : 'Audio: qualsiasi lingua.';
  const keyboard: InlineKeyboardButton[][] = [[tvButton('Conferma', `tc:${context.id}`)]];
  const pageSize = lines.join('\n').length > 2500 ? 1 : 2;
  if (lines.length > 5 || lines.join('\n').length > 2500) {
    const pages = Math.ceil(lines.length / pageSize);
    const index = Math.min(page, pages - 1);
    if (index > 0) {
      keyboard.push([tvButton('◀ Dettagli', `td:${context.id}:${index - 1}`)]);
    }
    if (index + 1 < pages) {
      keyboard.push([tvButton('Dettagli ▶', `td:${context.id}:${index + 1}`)]);
    }
    page = index;
  }
  keyboard.push(
    [tvButton('Cambia requisito audio', `tl:${context.id}`)],
    [
      tvButton('Modifica', `tv:episodes:${context.imdb}:${context.season}`),
      tvButton('Annulla', `tx:${context.id}`),
    ]
  );
  const visible =
    lines.length > 5 || lines.join('\n').length > 2500
      ? lines.slice(page * pageSize, page * pageSize + pageSize)
      : lines;
  await tvPresent(deps, {
    chat: context.chat,
    text: `Richiedi\n${visible.join('\n')}\n\n${context.notice ?? ''}\n${language}\nSe esiste una richiesta aperta compatibile, unirò questi episodi. Ti avviserò per la tua richiesta, senza aggiungere automaticamente altri episodi.\n${formatItalianImdbUrl(context.imdb)}`,
    keyboard: keyboard,
    messageId: messageId,
  });
};
export const prepareTvUpdate = async (
  deps: ResolvedDependencies,
  target: {
    user: number;
    chat: number;
    imdb: string;
    season: number;
    messageId?: number;
  }
) => {
  const { user, chat, imdb, season, messageId } = target;
  const [availability, catalog] = await Promise.all([
    checkTv(deps, imdb),
    tvCatalog(deps).season(imdb, season),
  ]);
  const coverage = episodeCoverage(availability, season, catalog);
  if (coverage.missing?.length === 0) {
    await tvPresent(deps, {
      chat: chat,
      text: `${formatSeason(season)}: ${coverage.status === 'complete' ? 'stagione completa' : 'tutti gli episodi usciti risultano su Plex'}.\nL’audio italiano non è verificato.`,
      keyboard: [
        [tvButton('Segui uscite', `tv:follow:${imdb}:${season}`)],
        [tvButton('Scegli episodi', `tv:episodes:${imdb}:${season}`)],
        [tvButton('Segnala problema', `tv:issue:${imdb}:${season}`)],
        [back(imdb)],
      ],
      messageId: messageId,
    });
    return;
  }
  const context = createTvContext(user, {
    chat: chat,
    imdb: imdb,
    season: season,
  });
  const episodes = coverage.missing;
  if (!episodes || !episodes.length || episodes.length > 200) {
    await tvPresent(deps, {
      chat: chat,
      text: `${formatSeason(season)} su Plex: ${episodeList(coverage.present)}.\nNon posso stabilire quali altri episodi sono usciti. Seleziona quelli che vuoi oppure richiedi una verifica della stagione.`,
      keyboard: [
        [tvButton('Scegli episodi', `tv:episodes:${imdb}:${season}`)],
        [tvButton('Richiedi verifica stagione', `tv:generic:${imdb}:${season}`)],
        [tvButton('Segui uscite', `tv:follow:${imdb}:${season}`)],
        [back(imdb)],
      ],
      messageId: messageId,
    });
    return;
  }
  context.goals = [
    {
      season,
      goal: newGoal({
        user: context.user,
        chat,
        episodes,
        generic: false,
        language: 'it',
        source: 'catalog',
        observedAt: catalog!.observedAt,
      }),
    },
  ];
  context.notice = 'Episodi assenti rispetto alle prime uscite originali riportate dal catalogo.';
  await showTvSummary(deps, context, messageId);
};
export const prepareTvWhole = async (
  deps: ResolvedDependencies,
  target: {
    user: number;
    chat: number;
    imdb: string;
    messageId?: number;
  }
) => {
  const { user, chat, imdb, messageId } = target;
  const series = await tvCatalog(deps).series(imdb);
  const seasons = series?.seasons
    .filter((item) => item.season > 0 && item.airDate && item.airDate < romeDay())
    .map((item) => item.season);
  if (!seasons?.length || seasons.length > 20 || !tvCatalog(deps).seasons) {
    await tvPresent(deps, {
      chat: chat,
      text: 'Seleziona le stagioni e gli episodi da richiedere. Il catalogo completo non è verificabile oppure supera 20 stagioni: suddividi la richiesta.',
      keyboard: [
        [tvButton('Inserisci selezione', `tv:manual:${imdb}`)],
        ...(!series
          ? [[tvButton('Richiesta generica intera serie', `tv:generic-series:${imdb}`)]]
          : []),
        [back(imdb)],
      ],
      messageId: messageId,
    });
    return;
  }
  const catalogs = await tvCatalog(deps).seasons!(imdb, seasons);
  if (!catalogs) {
    await showTvPicker(deps, {
      chat: chat,
      imdb: imdb,
      page: 0,
      messageId: messageId,
    });
    return;
  }
  const context = createTvContext(user, {
    chat: chat,
    imdb: imdb,
    season: seasons[0],
  });
  context.goals = catalogs
    .map((catalog) => ({
      season: catalog.season,
      goal: newGoal({
        user: context.user,
        chat,
        episodes: releasedEpisodes(catalog),
        generic: false,
        language: 'it',
        source: 'catalog',
        observedAt: catalog.observedAt,
      }),
    }))
    .filter((item) => item.goal.episodes.length);
  if (
    !context.goals.length ||
    context.goals.reduce((sum, item) => sum + item.goal.episodes.length, 0) > 200
  ) {
    await tvPresent(deps, {
      chat: chat,
      text: 'La selezione è vuota oppure supera 200 episodi. Suddividi la richiesta.',
      keyboard: [[tvButton('Scegli stagioni', `tv:pick:${imdb}:0`)]],
      messageId: messageId,
    });
    return;
  }
  context.notice =
    'Tutte le stagioni elencate, soltanto episodi già usciti. Conferma una volta per registrare il gruppo.';
  await showTvSummary(deps, context, messageId);
};
