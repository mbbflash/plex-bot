import { buildRequestRecord, requesterIds, type RequestRecord } from '../domain/request';
import { goalsCell, mergeGoal, episodeList, type EpisodeGoal } from '../domain/episode-goals';
import { formatSeason } from '../domain/episode-code';
import { withRequestAction } from '../domain/request-actions';
import { seasonState } from '../domain/series-overview';
import type { AvailabilityResult } from '../domain/plex-availability';
import { checkTv } from './tv-views';

import type { TvContext } from '../domain/tv-state';
import { findMetadata } from './metadata-lookup';
import { availableMetadata, metadataToRequestUpdate } from '../domain/request-metadata';
import { tryDeliverRequestLog } from './request-log-delivery';
import { saveTvState, tvButton, tvPresent } from './tv-common';
import type { ResolvedDependencies } from './types';
import { assertCanRequest } from './user-limits';
import { UserLimitError } from '../domain/user-limits';
interface RegistrationTarget {
  context: TvContext;
  season: number;
  goal: EpisodeGoal;
  availability: AvailabilityResult;
  username: string;
}
export const registerTvGoal = async (deps: ResolvedDependencies, target: RegistrationTarget) => {
  const { context, season, goal, availability, username } = target;
  const action = `tv:${context.id}:${season}`;
  const replay = await deps.store.getRow({
    action_id: action,
  });
  if (replay) {
    return replay;
  }
  const state = seasonState(availability, season);
  // Language is not inferred from presence; Italian requires an administrator's attestation.
  const satisfied =
    goal.language === 'any' && state.kind === 'present'
      ? goal.episodes.filter((n) => state.episodes.includes(n))
      : [];
  if (!goal.generic && satisfied.length === goal.episodes.length) {
    return undefined;
  }
  const accepted = {
    ...goal,
    satisfied,
  };
  let request = await deps.store.getRow({
    id: context.imdb,
    season,
  });
  if (!request || !requesterIds(request.users).includes(context.user)) {
    await assertCanRequest(deps, context.user);
  }
  const coverage =
    state.kind === 'present'
      ? episodeList(state.episodes)
      : availability.status === 'unknown'
        ? 'Non verificabile'
        : 'Non presente';
  if (request) {
    const update: Partial<RequestRecord> = {
      users: [...new Set([...requesterIds(request.users), context.user])].join('&'),
      episode_goals: mergeGoal(request.episode_goals, accepted),
      ...(!request.episode_goals ? { legacy_verification: 'pending' as const } : {}),
      action_ids: withRequestAction(request.action_ids, action),
      log_coverage: coverage,
      log_observed_at: new Date().toISOString(),
      delivery_status: 'pending',
      delivery_next_retry_at: '',
    };
    await deps.store.updateRequest(request, update);
    request = {
      ...request,
      ...update,
    };
  } else {
    request = {
      ...buildRequestRecord(
        {
          data: context.imdb,
          season,
          from: {
            id: Number(context.user),
            username,
          },
          message: {
            date: Math.floor(Date.now() / 1000),
          },
        },
        deps.logChannel
      ),
      episode_goals: goalsCell([accepted]),
      action_ids: withRequestAction(undefined, action),
      delivery_status: 'pending',
      content_type: 'series',
      log_coverage: coverage,
      log_observed_at: new Date().toISOString(),
    };
    await enrichAndSave(deps, request, context.imdb);
  }
  return request;
};
export const confirmTvRequest = async (
  deps: ResolvedDependencies,
  context: TvContext,
  username: string | undefined,
  messageId?: number
) => {
  if (!username) {
    await tvPresent(deps, {
      chat: context.chat,
      text: 'Imposta il tuo username Telegram, poi conferma questa scelta.',
      keyboard: [[tvButton('Conferma', `tc:${context.id}`)]],
      messageId: messageId,
    });
    return;
  }
  if (context.consumed) {
    await tvPresent(deps, {
      chat: context.chat,
      text: 'Questa scelta è già registrata. Controlla /richieste.',
      keyboard: [[tvButton('Nuova richiesta', 'start:new')]],
      messageId: messageId,
    });
    return;
  }
  const availability = await checkTv(deps, context.imdb, true);
  const lines: string[] = [];
  const deadline = Date.now() + 40_000;
  for (const item of context.goals) {
    if (context.done.includes(item.season)) {
      lines.push(`${formatSeason(item.season)} già registrata`);
      continue;
    }
    try {
      if (Date.now() >= deadline) {
        throw new Error('Batch execution budget exhausted');
      }
      const request = await registerTvGoal(deps, {
        context: context,
        season: item.season,
        goal: item.goal,
        availability: availability,
        username: username,
      });
      context.done.push(item.season);
      await saveTvState(deps, 'series_request_batches', context);
      lines.push(
        await registeredLine(deps, {
          item,
          availability,
          request,
        })
      );
    } catch (error) {
      await notifyOversizedTvCell(deps, context, error, item.season);
      await tvPresent(deps, {
        chat: context.chat,
        text: `${lines.join('\n')}\n${error instanceof UserLimitError ? `${error.message}\n` : ''}Non ho completato la registrazione delle altre stagioni. Riprendi questa stessa scelta; le parti già registrate non verranno duplicate.`,
        keyboard: [
          [tvButton('Riprendi registrazione', `tc:${context.id}`)],
          [tvButton('Le mie richieste', 'requests:active:0')],
        ],
        messageId: messageId,
      });
      return;
    }
  }
  context.consumed = true;
  await saveTvState(deps, 'series_request_batches', context);
  await tvPresent(deps, {
    chat: context.chat,
    text: `${lines.join('\n')}\n${availability.status === 'unknown' ? 'Disponibilità Plex non verificata.\n' : ''}Controlla lo stato con /richieste.`,
    keyboard: [
      [tvButton('Le mie richieste', 'requests:active:0')],
      [tvButton('Nuova richiesta', 'start:new')],
    ],
    messageId: messageId,
  });
};
const notifyOversizedTvCell = async (
  deps: ResolvedDependencies,
  context: TvContext,
  error: unknown,
  season: number
) => {
  if (!(error instanceof Error) || error.message !== 'Request cell size limit exceeded') {
    return;
  }
  try {
    await deps.api.sendMessage(
      deps.logChannel,
      `Limite di spazio della richiesta: impossibile ampliare ${context.imdb} ${formatSeason(season)}. Nessun obiettivo è stato troncato. Verifica la pratica prima della ripresa del batch ${context.id}.`
    );
  } catch {
    console.error('TV cell limit alert could not be delivered.');
  }
};
const enrichAndSave = async (deps: ResolvedDependencies, request: RequestRecord, imdb: string) => {
  const metadata = await findMetadata(deps.metadata, imdb, ['series']);
  if (availableMetadata(metadata)) {
    Object.assign(request, metadataToRequestUpdate(metadata));
  }
  await deps.store.saveRequest(request);
};
const registeredLine = async (
  deps: ResolvedDependencies,
  target: {
    item: TvContext['goals'][number];
    availability: AvailabilityResult;
    request?: RequestRecord;
  }
) => {
  const { item, availability, request } = target;
  if (!request) {
    return `${formatSeason(item.season)} · ${episodeList(item.goal.episodes)} già disponibile`;
  }
  const delivered = await tryDeliverRequestLog(request, deps);
  const state = seasonState(availability, item.season);
  const remaining =
    item.goal.language === 'any' && state.kind === 'present'
      ? item.goal.episodes.filter((n) => !state.episodes.includes(n))
      : item.goal.episodes;
  return `${formatSeason(item.season)} · ${episodeList(remaining)}: ${delivered ? 'richiesta inoltrata' : 'registrata, inoltro in attesa'}`;
};
