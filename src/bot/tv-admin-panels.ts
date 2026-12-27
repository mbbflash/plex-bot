import type { CallbackQuery } from 'grammy/types';
import type { RequestRecord } from '../domain/request';
import type { TvContext } from '../domain/tv-state';
import { formatEpisodeNumber } from '../domain/episode-code';
import { extractImdbId } from '../domain/imdb-identity';
import { goalsFromCell, episodeList, remainingEpisodes } from '../domain/episode-goals';
import { createTvContext, saveTvState, tvButton } from './tv-common';
import { rich } from './ask/rich';
import { requestCard, requestHeader } from './request-log-view';
import { smallPreview } from './telegram-messages';
import type { ResolvedDependencies } from './types';
import {
  adminScope,
  editAdminPanel,
  goalDescription,
  legacyDescription,
  openGoal,
  pendingLegacy,
} from './tv-admin-view';

export const pickAdminGoal = async (
  deps: ResolvedDependencies,
  request: RequestRecord,
  page = 0
) => {
  const goals = goalsFromCell(request.episode_goals);
  const choices = goals
    .map((goal, index) => ({ goal, index }))
    .filter(({ goal }) => openGoal(goal));
  page = Math.max(0, Math.min(page, Math.max(0, Math.ceil(choices.length / 5) - 1)));
  const rows = choices
    .slice(page * 5, page * 5 + 5)
    .map(({ goal, index }) => [
      tvButton(
        `Richiesta ${index + 1} · ${goalDescription(goal).slice(0, 90)}`,
        `tg:${request.request_id}:${index}`
      ),
    ]);
  if (pendingLegacy(request)) {
    rows.push([tvButton('Conferma richiesta precedente', `tg:${request.request_id}:legacy`)]);
  }
  if (page > 0) {
    rows.push([tvButton('◀', `tg:${request.request_id}:pick:${page - 1}`)]);
  }
  if ((page + 1) * 5 < choices.length) {
    rows.push([tvButton('▶', `tg:${request.request_id}:pick:${page + 1}`)]);
  }
  rows.push([tvButton('⬅️ Indietro', `tg:${request.request_id}:back`)]);
  await editAdminPanel(
    deps,
    request,
    requestCard(request, ['Scegli quale richiesta aggiornare. Le altre resteranno invariate.']),
    rows
  );
};

export const beginAdminConfirmation = async (
  deps: ResolvedDependencies,
  query: CallbackQuery,
  request: RequestRecord,
  action: string
) => {
  const goalIndex = Number(action);
  const goal = goalsFromCell(request.episode_goals)[goalIndex];
  if (
    action === 'legacy' ? !pendingLegacy(request) : action !== 'all' && (!goal || !openGoal(goal))
  ) {
    return;
  }
  const context = createTvContext(query.from.id, {
    chat: query.message!.chat.id,
    imdb: extractImdbId(request.id)!,
    season: request.season ?? 0,
    mode: 'admin-attest',
  });
  Object.assign(context, {
    requestId: request.request_id,
    adminMessageId: query.message!.message_id,
    adminScope: adminScope(request),
    adminAction: action === 'all' ? 'all' : action === 'legacy' ? 'legacy' : 'partial',
    goalIndex: action === 'legacy' ? -1 : action === 'all' ? -2 : goalIndex,
    selectedEpisodes: [],
  });
  if (context.adminAction === 'partial') {
    context.goals = [{ season: context.season, goal }];
  }
  await saveTvState(deps, 'series_request_batches', context);
  await showAdminConfirmation(deps, request, context);
};

export const showAdminConfirmation = async (
  deps: ResolvedDependencies,
  request: RequestRecord,
  context: TvContext,
  page = 0
) => {
  const prefix = `ta:${context.id}:`;
  const goal = context.goals[0]?.goal;
  const partial = context.adminAction === 'partial' && !goal.generic;
  let text = '';
  const rows = [];
  if (partial) {
    const remaining = remainingEpisodes(goal);
    page = Math.max(0, Math.min(page, Math.ceil(remaining.length / 12) - 1));
    const visible = remaining.slice(page * 12, page * 12 + 12);
    for (let offset = 0; offset < visible.length; offset += 3) {
      rows.push(
        visible
          .slice(offset, offset + 3)
          .map((episode) =>
            tvButton(
              `${context.selectedEpisodes!.includes(episode) ? '✅ ' : ''}${formatEpisodeNumber(episode)}`,
              `${prefix}toggle:${episode}`
            )
          )
      );
    }
    const navigation = [];
    if (page > 0) {
      navigation.push(tvButton('◀', `${prefix}page:${page - 1}`));
    }
    if ((page + 1) * 12 < remaining.length) {
      navigation.push(tvButton('▶', `${prefix}page:${page + 1}`));
    }
    if (navigation.length) {
      rows.push(navigation);
    }
    text += `Richiesta ${(context.goalIndex ?? 0) + 1}: ${goalDescription(goal)}.\nSeleziona gli episodi che hai aggiunto.\nSelezionati: ${context.selectedEpisodes!.length ? episodeList(context.selectedEpisodes!) : 'nessuno'}.\n`;
  } else if (context.adminAction === 'all') {
    const goals = goalsFromCell(request.episode_goals).filter(openGoal);
    text += `Confermi che TUTTE le ${goals.length} richieste ancora aperte di questa stagione sono soddisfatte?\n`;
    const episodes = [...new Set(goals.filter((g) => !g.generic).flatMap(remainingEpisodes))];
    if (episodes.length) {
      const list = episodeList(episodes);
      text += `Episodi richiesti: ${list.length > 900 ? `${episodes.length} episodi, tutti quelli richiesti` : list}.\n`;
    }
    if (goals.some((g) => g.generic)) {
      text += 'Include la stagione richiesta senza un elenco preciso di episodi.\n';
    }
    if (pendingLegacy(request)) {
      text += `${legacyDescription(request)}\n`;
    }
    text += goals.some((g) => g.language === 'it')
      ? 'Confermi anche l’audio italiano dove richiesto.\n'
      : 'Audio: qualsiasi lingua.\n';
  } else {
    text +=
      context.adminAction === 'legacy'
        ? `${legacyDescription(request)}\nConfermi l’intero contenuto e i requisiti della richiesta precedente? Le altre richieste restano invariate.\n`
        : `Richiesta ${(context.goalIndex ?? 0) + 1}: ${goalDescription(goal)}.\nConfermi che la stagione richiesta è disponibile?\n`;
  }
  text +=
    partial || context.adminAction === 'partial'
      ? `Confermando dichiari di aver verificato anche l’audio ${goal.language === 'it' ? 'italiano' : 'richiesto'}.`
      : 'Conferma solo dopo aver controllato il contenuto e tutti i requisiti indicati.';
  if (!partial || context.selectedEpisodes!.length) {
    rows.push([tvButton('✅ Conferma aggiunta', `${prefix}confirm`)]);
  }
  rows.push([tvButton('Annulla', `${prefix}back`)]);
  await editAdminPanel(
    deps,
    request,
    {
      ...rich([...requestHeader(request), `\n\n${text}`]),
      link_preview_options: smallPreview(request.title ? undefined : request.id),
    },
    rows
  );
};
