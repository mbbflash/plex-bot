import type { CallbackQuery } from 'grammy/types';
import type { ContentType } from '../../domain/content-type';
import { formatSeason } from '../../domain/episode-code';
import { AvailabilityResult, plexCheckOptions } from '../../domain/plex-availability';
import { formatAvailability, formatSeasonCoverage } from '../../domain/plex-format';
import {
  buildRequestRecord,
  formatRequestAge,
  requesterIds,
  RequestRecord,
} from '../../domain/request';
import { availableMetadata, metadataToRequestUpdate } from '../../domain/request-metadata';
import { seasonRequestKind } from '../../domain/series-overview';
import { requestActions, withRequestAction } from '../../domain/request-actions';
import { formatLogMessage, LogMessageDetails } from '../log-message';
import { adminKeyboard } from '../admin-actions';
import { completeMissingMetadata, findMetadata } from '../metadata-lookup';
import { logSatisfiedRequest } from '../satisfied-log';
import { showSeriesCard } from '../series-card';
import * as template from '../templates';
import { clearInlineKeyboard } from '../telegram-messages';
import type { ResolvedDependencies } from '../types';

export interface RequestData {
  imdbId: string;
  type: ContentType;
  season?: number;
}

interface SubmissionContext extends Pick<LogMessageDetails, 'coverage' | 'kind'> {
  chatId: number;
  type: ContentType;
  unverified: boolean;
}

/** Riconosce i pulsanti che inoltrano una richiesta, compresi quelli legacy. */
export const parseRequestData = (query: CallbackQuery): RequestData | undefined => {
  // Il terzo segmento opzionale è il riferimento al log dei pulsanti legacy: viene ignorato.
  const seasonMatch = query.data?.match(/^series-season:(tt\d+):(\d+)(?::\d+)?$/);
  if (seasonMatch) {
    const season = Number(seasonMatch[2]);
    return Number.isSafeInteger(season)
      ? { type: 'series', imdbId: seasonMatch[1], season }
      : undefined;
  }
  const match = query.data?.match(/^(movie|series):(tt\d+)$/);
  if (match) {
    return { type: match[1] as ContentType, imdbId: match[2] };
  }
  const legacy = query.data?.match(/^tt\d+$/)?.[0];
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
  const { api, logChannel, store } = dependencies;
  await store.saveRequest(request);
  const creation =
    request.season === undefined
      ? template.creation
      : template.seasonCreation(formatSeason(request.season));
  await api.sendMessage(
    context.chatId,
    withPlexWarning(creation, context.unverified),
    template.newRequestKeyboard
  );
  const logMessage = await api.sendMessage(
    logChannel,
    formatLogMessage(request, { ...context, users: 1 }),
    adminKeyboard(request)
  );
  await store.updateRequest(request, {
    chat_id: String(logMessage.chat.id),
    msg_id: String(logMessage.message_id),
  });
};

const joinExistingRequest = async (
  query: CallbackQuery,
  prior: RequestRecord,
  context: SubmissionContext,
  dependencies: ResolvedDependencies
): Promise<void> => {
  const { api, store } = dependencies;
  const { chatId, unverified } = context;
  const existing = await store.addUser(prior, query.from.id, query.id);
  const users = requesterIds(existing.users);
  const userId = query.from.id;
  const requestedAgo = formatRequestAge(existing.timestamp);
  if (requesterIds(prior.users).includes(String(userId))) {
    await api.sendMessage(
      chatId,
      withPlexWarning(
        `${requestSubject(existing)} è già stato richiesto ${requestedAgo}.\nFai già parte della lista di utenti che verranno avvisati quando la richiesta verrà gestita.`,
        unverified
      ),
      template.newRequestKeyboard
    );
    return;
  }
  // Il completamento dei metadati non deve mai bloccare l'aggiunta a una richiesta esistente.
  await completeMissingMetadata(prior, [context.type], dependencies);
  await api.sendMessage(
    chatId,
    withPlexWarning(joinedUserMessage(existing, requestedAgo), unverified),
    template.newRequestKeyboard
  );
  if (existing.msg_id && existing.chat_id) {
    await api.editMessageText(
      existing.chat_id,
      Number(existing.msg_id),
      formatLogMessage(existing, { ...context, users: users.length }),
      adminKeyboard(existing)
    );
  }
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
  if (!query.from.username) {
    await api.sendMessage(query.from.id, template.missingName, { parse_mode: 'MarkdownV2' });
    return;
  }
  const previous = await store.getRow({ action_id: query.id });
  if (previous && requestActions(previous.action_ids).includes(query.id)) {
    await api.sendMessage(
      message.chat.id,
      'Questa conferma è già stata registrata. Puoi consultarne lo stato con /richieste.',
      template.newRequestKeyboard
    );
    return;
  }
  await clearInlineKeyboard(api, message.chat.id, message.message_id);
  await api.sendMessage(message.chat.id, template.submitProgress);
  const { imdbId, type, season } = requestData;
  // La conferma stagionale segue da vicino il controllo mostrato all'utente: la cache degli
  // esiti viene ignorata per rileggere gli episodi, senza ricaricare l'inventario.
  const availability = await plex.find(
    imdbId,
    type,
    plexCheckOptions(metadata, imdbId, type, season === undefined ? {} : { skipRecent: true })
  );
  if (season === undefined && availability.status === 'present') {
    await reportPresent(query, requestData, availability, dependencies);
    return;
  }
  const context: SubmissionContext = {
    chatId: message.chat.id,
    type,
    unverified: availability.status === 'unknown',
    ...(season === undefined
      ? {}
      : {
          coverage: formatSeasonCoverage(availability, season),
          kind: seasonRequestKind(availability, season),
        }),
  };
  const request = buildRequestRecord(
    {
      data: imdbId,
      season,
      from: { id: query.from.id, username: query.from.username },
      message: { date: message.date },
    },
    logChannel
  );
  request.action_ids = withRequestAction(undefined, query.id);
  const existing = await store.getRow({ id: request.id, season: request.season });
  if (existing) {
    await joinExistingRequest(query, existing, context, dependencies);
    return;
  }
  const found = await findMetadata(metadata, imdbId, [type]);
  const enrichedRequest = availableMetadata(found)
    ? { ...request, ...metadataToRequestUpdate(found) }
    : request;
  await createRequest(enrichedRequest, context, dependencies);
};
