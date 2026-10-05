import type { TvContext } from '../../domain/tv-state';
import type { ResolvedDependencies } from '../types';
import type { Message } from 'grammy/types';
import { formatSeason } from '../../domain/episode-code';
import { parseSeason } from '../../domain/request';
import { episodeList, newGoal, parseEpisodes } from '../../domain/episode-goals';
import {
  ownedTvContext,
  replyTvToken,
  saveTvState,
  tvButton,
  tvPresent,
  tvPrompt,
  tvCatalog,
} from '../tv-common';
import { prepareTvUpdate, showTvSummary } from '../tv-views';
const manualPrompt =
  'Inserisci una stagione (3 o S03), oppure stagione ed episodi: S03: 7-8. Per più stagioni: S01: 1-8; S03: 7-8. Massimo 20 stagioni e 200 episodi.';
const issuePrompt =
  'Indica gli episodi e una nota facoltativa, separata da |. Esempio: 7-8 | audio italiano assente. Nota massimo 500 caratteri.';
export const handleTvReply = async (
  message: Message,
  deps: ResolvedDependencies
): Promise<boolean> => {
  const token = replyTvToken(message);
  if (!token || !message.from) {
    return false;
  }
  if (!deps.tvFlowEnabled) {
    await tvPresent(deps, {
      chat: message.chat.id,
      text: 'Flusso serie sospeso. Controlla /richieste.',
      keyboard: [],
    });
    return true;
  }
  const context = await ownedTvContext(deps, token, message.from.id, message.chat.id);
  if (!context || context.consumed) {
    await tvPresent(deps, {
      chat: message.chat.id,
      text: 'Scelta scaduta o già acquisita. Riapri la scheda.',
      keyboard: [[tvButton('Nuova richiesta', 'start:new')]],
    });
    return true;
  }
  const text = message.text ?? '';
  if (context.mode === 'season-input' && parseSeason(text) !== undefined) {
    context.consumed = true;
    await saveTvState(deps, 'series_request_batches', context);
    await prepareTvUpdate(deps, {
      user: message.from.id,
      chat: message.chat.id,
      imdb: context.imdb,
      season: parseSeason(text)!,
    });
    return true;
  }
  if (context.mode === 'issue-input') {
    return issueReply(deps, context, text);
  }
  if (context.mode !== 'episodes' && context.mode !== 'season-input') {
    return true;
  }
  return episodesReply(deps, context, text);
};
const issueReply = async (deps: ResolvedDependencies, context: TvContext, text: string) => {
  const separator = text.indexOf('|');
  const episodes = parseEpisodes(separator < 0 ? text : text.slice(0, separator));
  const note = separator < 0 ? '' : text.slice(separator + 1).trim();
  if (!episodes || note.length > 500) {
    await tvPrompt(deps, context, `Input non valido. ${issuePrompt}`);
    return true;
  }
  context.mode = 'issue';
  context.note = note;
  context.goals = [
    {
      season: context.season,
      goal: newGoal({
        user: context.user,
        chat: context.chat,
        episodes,
        generic: false,
        language: 'any',
        source: 'manual',
        observedAt: new Date().toISOString(),
      }),
    },
  ];
  await saveTvState(deps, 'series_request_batches', context);
  await tvPresent(deps, {
    chat: context.chat,
    text: `Segnala ${context.issueReason} · ${formatSeason(context.season)} · ${episodeList(episodes)}\n${note}\nLa segnalazione sarà unita a un problema aperto equivalente.`,
    keyboard: [
      [tvButton('Conferma segnalazione', `tc:${context.id}`)],
      [tvButton('Annulla', `tx:${context.id}`)],
    ],
  });
  return true;
};
const episodesReply = async (deps: ResolvedDependencies, context: TvContext, text: string) => {
  const selections =
    context.mode === 'episodes'
      ? [
          {
            season: context.season,
            episodes: parseEpisodes(text),
          },
        ]
      : text.split(';').map((part) => {
          const match = part.trim().match(/^(?:S)?(\d+)\s*:\s*(.+)$/i);
          return {
            season: match ? Number(match[1]) : -1,
            episodes: match ? parseEpisodes(match[2]) : undefined,
          };
        });
  if (
    !selections.length ||
    selections.length > 20 ||
    selections.some(
      (item) => !Number.isSafeInteger(item.season) || item.season < 0 || !item.episodes
    ) ||
    new Set(selections.map((item) => item.season)).size !== selections.length ||
    selections.reduce((sum, item) => sum + (item.episodes?.length ?? 0), 0) > 200
  ) {
    await tvPrompt(
      deps,
      context,
      `Input non valido: niente è stato registrato.\n${context.mode === 'season-input' ? manualPrompt : 'Scrivi episodi positivi, ad esempio 7-8 oppure 2, 5, 7-8. Massimo 200.'}`
    );
    return true;
  }
  context.mode = 'request';
  context.goals = selections.map((item) => ({
    season: item.season,
    goal: newGoal({
      user: context.user,
      chat: context.chat,
      episodes: item.episodes!,
      generic: false,
      source: 'manual',
      language: 'it',
      observedAt: new Date().toISOString(),
    }),
  }));
  context.notice =
    'Selezione manuale: numerazione, uscita e disponibilità italiana non garantite. Include eventuali episodi futuri indicati da te.';
  if (selections.length === 1) {
    const catalog = await tvCatalog(deps).season(context.imdb, selections[0].season);
    if (catalog) {
      context.notice +=
        '\nIl catalogo descrive prime uscite originali, senza garanzia di audio italiano.';
    }
  }
  await showTvSummary(deps, context);
  return true;
};
