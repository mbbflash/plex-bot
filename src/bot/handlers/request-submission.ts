import type { CallbackQuery } from 'grammy/types';
import type { ContentType } from '../../domain/content-type';
import { formatSeason } from '../../domain/episode-code';
import { AvailabilityResult, plexCheckOptions } from '../../domain/plex-availability';
import { formatAvailability, formatSeasonCoverage } from '../../domain/plex-format';
import { seasonState } from '../../domain/series-overview';
import {
  buildRequestRecord,
  formatRequestAge,
  requesterIds,
  RequestRecord,
} from '../../domain/request';
import { availableMetadata, metadataToRequestUpdate } from '../../domain/request-metadata';
import { mergeSeasonIntent, seasonAction, SeasonContext } from '../../domain/season-intent';
import { requestSeasonConsent } from '../season-intent-consent';
import { requestActions, withRequestAction } from '../../domain/request-actions';
import { tryDeliverRequestLog } from '../request-log-delivery';
import { completeMissingMetadata, findMetadata } from '../metadata-lookup';
import { logSatisfiedRequest } from '../satisfied-log';
import { showSeasonCard, showSeriesCard } from '../series-card';
import * as template from '../templates';
import { clearInlineKeyboard } from '../telegram-messages';
import type { ResolvedDependencies } from '../types';
import { assertCanRequest } from '../user-limits';

export interface RequestData {
  imdbId: string;
  type: ContentType;
  season?: number;
  context?: SeasonContext;
  availability?: AvailabilityResult;
}

interface SubmissionContext {
  /** Copertura Plex della stagione al momento della richiesta. */
  coverage?: string;
  /** Che cosa manca, distinto da ciò che si vede su Plex. */
  kind?: string;
  chatId: number;
  type: ContentType;
  unverified: boolean;
  seasonContext?: SeasonContext;
}

/** Riconosce i pulsanti che inoltrano una richiesta, compresi quelli legacy. */
export const parseRequestData = (query: CallbackQuery): RequestData | undefined => {
  // Il terzo segmento opzionale è il riferimento al log dei pulsanti legacy: viene ignorato.
  const seasonMatch = query.data?.match(/^series-season:(tt\d{1,10}):(\d{1,4})(?::\d+)?$/);
  if (seasonMatch) {
    const season = Number(seasonMatch[2]);
    return Number.isSafeInteger(season)
      ? { type: 'series', imdbId: seasonMatch[1], season }
      : undefined;
  }
  const match = query.data?.match(/^(movie|series):(tt\d{1,10})$/);
  if (match) {
    return { type: match[1] as ContentType, imdbId: match[2] };
  }
  const legacy = query.data?.match(/^tt\d{1,10}$/)?.[0];
  if (!legacy) {
    return undefined;
  }
  const text = query.message && 'text' in query.message ? (query.message.text ?? '') : '';
  return { imdbId: legacy, type: /serie/i.test(text) ? 'series' : 'movie' };
};

const withPlexWarning = (message: string, unverified: boolean): string =>
  unverified ? `${message}${template.plexUnverifiedSuffix}` : message;

const requestSubject = (request: RequestRecord): string =>
  request.season === undefined ? 'Questo contenuto' : `La stagione ${formatSeason(request.season)}`;

const joinedUserMessage = (request: RequestRecord, requestedAgo: string): string => {
  const subject = requestSubject(request).toLocaleLowerCase('it-IT');
  return request.status === 'attesa'
    ? `Qualcuno ha già richiesto ${subject} ${requestedAgo}.\nLa richiesta è ancora in attesa e potrebbe richiedere un po' di tempo.\n\nTi notificherò quando verrà gestita.`
    : `Qualcuno ha già richiesto ${subject} ${requestedAgo}.\nAvviserò anche te quando la richiesta verrà gestita. 👍🏻`;
};

/**
 * Contenuto intero già presente alla conferma. Per un film il tentativo viene registrato come
 * già soddisfatto; per una serie (pulsante legacy o serie aggiunta nel frattempo) si torna alla
 * scheda Plex, da cui l'utente può chiedere stagioni o episodi.
 */
const reportPresent = async (
  query: CallbackQuery,
  requestData: RequestData,
  availability: AvailabilityResult,
  dependencies: ResolvedDependencies
): Promise<void> => {
  const chatId = query.message!.chat.id;
  if (requestData.type === 'series') {
    await showSeriesCard(dependencies, { chatId, imdbId: requestData.imdbId, availability });
    return;
  }
  await logSatisfiedRequest(dependencies, query, requestData.imdbId, availability);
  const details = formatAvailability(availability);
  await dependencies.api.sendMessage(
    chatId,
    `${template.requestNotForwarded} ${details.charAt(0).toLowerCase()}${details.slice(1)}`,
    template.newRequestKeyboard
  );
};

const createRequest = async (
  request: RequestRecord,
  context: SubmissionContext,
  dependencies: ResolvedDependencies
): Promise<void> => {
  const pending: RequestRecord = {
    ...request,
    delivery_status: 'pending',
    delivery_attempts: 0,
    log_kind: context.kind,
    log_coverage: context.coverage,
    log_observed_at: new Date().toISOString(),
  };
  await dependencies.store.saveRequest(pending);
  const delivered = await tryDeliverRequestLog(pending, dependencies, { explicit: true });
  const creation =
    request.season === undefined
      ? template.creation
      : template.seasonCreation(formatSeason(request.season));
  await dependencies.api.sendMessage(
    context.chatId,
    withPlexWarning(delivered ? creation : template.deliveryPending, context.unverified),
    template.newRequestKeyboard
  );
};

const joinExistingRequest = async (
  query: CallbackQuery,
  prior: RequestRecord,
  context: SubmissionContext,
  dependencies: ResolvedDependencies
): Promise<void> => {
  const already = requesterIds(prior.users).includes(String(query.from.id));
  if (!already) {
    await assertCanRequest(dependencies, query.from.id);
  }
  const existing = context.seasonContext
    ? await dependencies.store.addUser(prior, query.from.id, query.id, {
        context: context.seasonContext,
        coverage: context.coverage!,
        observedAt: new Date().toISOString(),
      })
    : already
      ? prior
      : await dependencies.store.addUser(prior, query.from.id, query.id);
  const delivered = await tryDeliverRequestLog(existing, dependencies, { explicit: true });
  const requestedAgo = formatRequestAge(existing.timestamp);
  if (!already) {
    await completeMissingMetadata(prior, [context.type], dependencies);
  }
  const feedback = already
    ? `${requestSubject(existing)} è già stato richiesto ${requestedAgo}.\nFai già parte della lista di utenti che verranno avvisati quando la richiesta verrà gestita.`
    : joinedUserMessage(existing, requestedAgo);
  await dependencies.api.sendMessage(
    context.chatId,
    withPlexWarning(feedback, context.unverified) +
      (delivered ? '' : `\n\n${template.deliveryPending}`),
    template.newRequestKeyboard
  );
};

const resumeSubmission = async (
  query: CallbackQuery,
  requestData: RequestData,
  dependencies: ResolvedDependencies
): Promise<boolean> => {
  if (!query.from.username) {
    await dependencies.api.sendMessage(query.from.id, template.missingName, {
      parse_mode: 'MarkdownV2',
    });
    return true;
  }
  if (requestData.season !== undefined && !requestData.context) {
    await showSeasonCard(dependencies, {
      chatId: query.message!.chat.id,
      editMessageId: query.message!.message_id,
      imdbId: requestData.imdbId,
      season: requestData.season,
    });
    return true;
  }
  const previous = await dependencies.store.getRow({ action_id: query.id });
  if (previous && requestActions(previous.action_ids).includes(query.id)) {
    const delivered = await tryDeliverRequestLog(previous, dependencies);
    await dependencies.api.sendMessage(
      query.message!.chat.id,
      delivered || previous.status === 'completata' || previous.status === 'declinata'
        ? 'Questa conferma è già stata registrata. Puoi consultarne lo stato con /richieste.'
        : template.deliveryPending,
      template.newRequestKeyboard
    );
    return true;
  }
  return false;
};

/** Inoltra una richiesta dopo il controllo Plex, creando una riga o aggiungendo l'utente. */
export const submitRequest = async (
  query: CallbackQuery,
  requestData: RequestData,
  dependencies: ResolvedDependencies
): Promise<void> => {
  const { api, logChannel, store, plex, metadata } = dependencies;
  const message = query.message;
  if (!message) {
    return;
  }
  if (await resumeSubmission(query, requestData, dependencies)) {
    return;
  }
  await clearInlineKeyboard(api, message.chat.id, message.message_id);
  await api.sendMessage(message.chat.id, template.submitProgress);
  const { imdbId, type, season } = requestData;
  // La conferma stagionale segue da vicino il controllo mostrato all'utente: la cache degli
  // esiti viene ignorata per rileggere gli episodi, senza ricaricare l'inventario.
  const availability =
    requestData.availability ??
    (await plex.find(
      imdbId,
      type,
      plexCheckOptions(metadata, imdbId, type, season === undefined ? {} : { skipRecent: true })
    ));
  if (season === undefined && availability.status === 'present') {
    await reportPresent(query, requestData, availability, dependencies);
    return;
  }
  const context: SubmissionContext = {
    chatId: message.chat.id,
    type,
    unverified:
      availability.status === 'unknown' ||
      (season !== undefined && seasonState(availability, season).kind === 'unnumbered'),
    ...(season === undefined
      ? {}
      : {
          coverage: formatSeasonCoverage(availability, season),
          kind: requestData.context!.intent.label,
          seasonContext: requestData.context,
        }),
  };
  const request = buildRequestRecord(
    {
      data: imdbId,
      season,
      from: { id: query.from.id, username: query.from.username! },
      message: { date: Math.floor(Date.now() / 1000) },
    },
    logChannel
  );
  request.action_ids = withRequestAction(undefined, query.id);
  if (requestData.context) {
    request.action_ids = withRequestAction(
      request.action_ids,
      seasonAction(requestData.context.token)
    );
    request.season_intents = mergeSeasonIntent(
      undefined,
      requestData.context.intent,
      String(query.from.id)
    );
  }
  const existing = await store.getRow({ id: request.id, season: request.season });
  if (existing) {
    if (await requestSeasonConsent(existing, requestData.context, dependencies)) {
      return;
    }
    await joinExistingRequest(query, existing, context, dependencies);
    return;
  }
  await assertCanRequest(dependencies, query.from.id);
  const found = await findMetadata(metadata, imdbId, [type]);
  const enrichedRequest = availableMetadata(found)
    ? { ...request, ...metadataToRequestUpdate(found) }
    : request;
  await createRequest(enrichedRequest, context, dependencies);
};
