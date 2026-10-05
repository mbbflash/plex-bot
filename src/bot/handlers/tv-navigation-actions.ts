import type { TvContext, IssueReason } from '../../domain/tv-state';
import type { ResolvedDependencies } from '../types';
import { formatSeason } from '../../domain/episode-code';
import { formatItalianImdbUrl } from '../../domain/imdb-identity';
import { newGoal } from '../../domain/episode-goals';
import { createTvContext, saveTvState, tvButton, tvPresent, tvPrompt } from '../tv-common';
import {
  prepareTvUpdate,
  prepareTvWhole,
  showTvHome,
  showTvOptions,
  showTvPicker,
  showTvSummary,
} from '../tv-views';
type NavigationTarget = {
  mode: string;
  user: number;
  chat: number;
  imdb: string;
  season: number;
  messageId?: number;
  route?: RegExpMatchArray | null;
};
const manualPrompt =
  'Inserisci una stagione (3 o S03), oppure stagione ed episodi: S03: 7-8. Per più stagioni: S01: 1-8; S03: 7-8. Massimo 20 stagioni e 200 episodi.';
const issuePrompt =
  'Indica gli episodi e una nota facoltativa, separata da |. Esempio: 7-8 | audio italiano assente. Nota massimo 500 caratteri.';
const followSummary = async (
  deps: ResolvedDependencies,
  context: TvContext,
  messageId?: number
) => {
  await saveTvState(deps, 'series_request_batches', context);
  await tvPresent(deps, {
    chat: context.chat,
    text: `Segui ${formatSeason(context.season)}\nTi avviserò dei nuovi episodi aggiunti su Plex di questa stagione. Non richiede acquisizione automatica e non include le stagioni successive. Puoi disattivarlo da /richieste.\n${formatItalianImdbUrl(context.imdb)}`,
    keyboard: [
      [tvButton('Conferma seguito', `tc:${context.id}`)],
      [tvButton('Annulla', `tx:${context.id}`)],
    ],
    messageId: messageId,
  });
};
export const openHome = async (deps: ResolvedDependencies, target: NavigationTarget) => {
  const { user, chat, imdb, messageId } = target;
  await showTvHome(deps, {
    user: user,
    chat: chat,
    imdb: imdb,
    messageId: messageId,
  });
};
export const openOptions = async (deps: ResolvedDependencies, target: NavigationTarget) => {
  const { chat, imdb, season, messageId } = target;
  await showTvOptions(deps, {
    chat: chat,
    imdb: imdb,
    season: season,
    messageId: messageId,
  });
};
export const openPicker = async (deps: ResolvedDependencies, target: NavigationTarget) => {
  const { chat, imdb, season, messageId } = target;
  await showTvPicker(deps, {
    chat: chat,
    imdb: imdb,
    page: season,
    messageId: messageId,
  });
};
export const openUpdate = async (deps: ResolvedDependencies, target: NavigationTarget) => {
  const { user, chat, imdb, season, messageId } = target;
  await prepareTvUpdate(deps, {
    user: user,
    chat: chat,
    imdb: imdb,
    season: season,
    messageId: messageId,
  });
};
export const openWhole = async (deps: ResolvedDependencies, target: NavigationTarget) => {
  const { user, chat, imdb, messageId } = target;
  await prepareTvWhole(deps, {
    user: user,
    chat: chat,
    imdb: imdb,
    messageId: messageId,
  });
};
export const openEpisodeInput = async (deps: ResolvedDependencies, target: NavigationTarget) => {
  const { user, chat, imdb, season, mode } = target;
  const context = createTvContext(user, {
    chat: chat,
    imdb: imdb,
    season: season,
    mode: mode === 'manual' ? 'season-input' : 'episodes',
  });
  await tvPrompt(
    deps,
    context,
    `${mode === 'manual' ? manualPrompt : `Quali episodi di ${formatSeason(season)}? Scrivi 7-8 oppure 2, 5, 7-8.`}\n${formatItalianImdbUrl(imdb)}`
  );
};
export const openFollow = async (deps: ResolvedDependencies, target: NavigationTarget) => {
  const { user, chat, imdb, season, messageId } = target;
  await followSummary(
    deps,
    createTvContext(user, {
      chat: chat,
      imdb: imdb,
      season: season,
      mode: 'follow',
    }),
    messageId
  );
};
export const openGeneric = async (deps: ResolvedDependencies, target: NavigationTarget) => {
  const { user, chat, imdb, season, messageId } = target;
  const context = createTvContext(user, {
    chat: chat,
    imdb: imdb,
    season: season,
  });
  context.goals = [
    {
      season,
      goal: newGoal({
        user: String(user),
        chat,
        episodes: [],
        generic: true,
        source: 'manual',
        language: 'it',
        observedAt: new Date().toISOString(),
      }),
    },
  ];
  context.notice =
    'Richiesta generica: episodi e uscite non verificabili. L’amministratore verificherà la stagione.';
  await showTvSummary(deps, context, messageId);
};
export const openIssue = async (deps: ResolvedDependencies, target: NavigationTarget) => {
  const { chat, imdb, season, messageId } = target;
  await tvPresent(deps, {
    chat: chat,
    text: `Che problema c’è in ${formatSeason(season)}?`,
    keyboard: (['audio', 'subtitles', 'file', 'quality', 'other'] as IssueReason[]).map(
      (reason) => [
        tvButton(
          {
            audio: 'Audio',
            subtitles: 'Sottotitoli',
            file: 'File non riproducibile',
            quality: 'Qualità',
            other: 'Altro',
          }[reason],
          `tv:reason:${imdb}:${season}:${reason}`
        ),
      ]
    ),
    messageId: messageId,
  });
};
export const openIssueInput = async (deps: ResolvedDependencies, target: NavigationTarget) => {
  const { user, chat, imdb, season, route } = target;
  const context = createTvContext(user, {
    chat: chat,
    imdb: imdb,
    season: season,
    mode: 'issue-input',
  });
  context.issueReason = route![4] as IssueReason;
  await tvPrompt(deps, context, `${issuePrompt}\n${formatItalianImdbUrl(imdb)}`);
};
