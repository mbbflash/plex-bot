/* eslint-disable max-lines -- This coordinator intentionally keeps the complete callback workflow together. */
import type { CallbackQuery } from 'grammy/types';
import {
  buildRequestRecord,
  formatRequestAge,
  requesterIds,
  RequestRecord,
  RequestStatus,
} from '../../domain/request';
import type { ContentType } from '../../domain/content-type';
import { formatSeason } from '../../domain/episode-code';
import { AvailabilityResult, plexCheckOptions } from '../../domain/plex-availability';
import { formatAvailability, formatSeasonCoverage } from '../../domain/plex-format';
import { seasonRequestKind } from '../../domain/series-overview';
import { availableMetadata, metadataToRequestUpdate } from '../../domain/request-metadata';
import { withDefaultDependencies } from '../dependencies';
import { formatLogMessage, LogMessageDetails, requestKeyFromLog } from '../log-message';
import { completeMissingMetadata, findMetadata } from '../metadata-lookup';
import { logSatisfiedRequest } from '../satisfied-log';
import { showSeasonCard, showSeasonPicker, showSeriesCard } from '../series-card';
import * as template from '../templates';
import { searchQuestion, startMenuOptions, startSelection } from '../start-menu';
import { clearInlineKeyboard } from '../telegram-messages';
import type { HandlerDependencies, ResolvedDependencies } from '../types';
import { handleRequestHistoryCallback } from './request-history-handler';

/** Tipo del contenuto che l'utente ha rifiutato come primo risultato IMDb. */
const retryTypes: Record<string, ContentType> = {
  'retry series': 'series',
  'retry movie': 'movie',
};

interface StatusTransition {
  status: RequestStatus;
  label: string;
}

const statusTransitions: Record<string, StatusTransition> = {
  stall: { status: 'attesa', label: '⏸ In attesa' },
  success: { status: 'completata', label: '✅ completata' },
  deny: { status: 'declinata', label: '❌ declinata' },
};

interface RequestData {
  imdbId: string;
  type: ContentType;
  season?: number;
}

interface SubmissionContext extends Pick<LogMessageDetails, 'coverage' | 'kind'> {
  chatId: number;
  unverified: boolean;
}

/** Coordina le callback dei pulsanti utente e del pannello amministrativo. */
export class CallbackQueryHandler {
  constructor(private readonly dependencies: ResolvedDependencies) {}

  async handle(query: CallbackQuery): Promise<void> {
    const { api } = this.dependencies;
    await api.answerCallbackQuery(query.id);
    const message = query.message;
    const action = query.data;
    if (!message || !action) {
      return;
    }
    if (this.isLogChannel(message.chat.id)) {
      await this.closeRequest(query);
      return;
    }
    if (await handleRequestHistoryCallback(query, this.dependencies)) {
      return;
    }
    if (action === 'start:new') {
      await api.sendMessage(message.chat.id, template.start, startMenuOptions());
      return;
    }
    const selectedType = startSelection(action);
    if (selectedType) {
      await this.clearKeyboard(message.chat.id, message.message_id);
      await api.sendMessage(message.chat.id, searchQuestion(selectedType), {
        reply_markup: { force_reply: true },
      });
      return;
    }
    const retryType = retryTypes[action];
    if (retryType) {
      await this.clearKeyboard(message.chat.id, message.message_id);
      await api.sendMessage(
        message.chat.id,
        template.retryPrompt(
          'Oops! Devo essermi sbagliato 🤔.\n\n',
          template.contentSubject[retryType]
        ),
        { reply_markup: { force_reply: true } }
      );
      return;
    }
    if (await this.navigate(message, action)) {
      return;
    }

    const requestData = this.requestData(query);
    if (!requestData) {
      return;
    }
    await this.submitRequest(query, requestData);
  }

  private async submitRequest(query: CallbackQuery, requestData: RequestData): Promise<void> {
    const { api, logChannel, store, plex, metadata } = this.dependencies;
    const message = query.message;
    if (!message) {
      return;
    }
    if (!query.from.username) {
      await api.sendMessage(query.from.id, template.missingName, { parse_mode: 'MarkdownV2' });
      return;
    }
    await this.clearKeyboard(message.chat.id, message.message_id);
    await api.sendMessage(message.chat.id, template.submitProgress);
    // La conferma stagionale segue da vicino il controllo mostrato all'utente: la cache degli
    // esiti viene ignorata per rileggere gli episodi, senza ricaricare l'inventario.
    const availability = await plex.find(
      requestData.imdbId,
      requestData.type,
      plexCheckOptions(
        metadata,
        requestData.imdbId,
        requestData.type,
        requestData.season === undefined ? {} : { skipRecent: true }
      )
    );
    if (requestData.season === undefined && availability.status === 'present') {
      await this.reportPresent(message.chat.id, query, requestData, availability);
      return;
    }
    const context: SubmissionContext = {
      chatId: message.chat.id,
      unverified: availability.status === 'unknown',
      ...(requestData.season === undefined
        ? {}
        : {
            coverage: formatSeasonCoverage(availability, requestData.season),
            kind: seasonRequestKind(availability, requestData.season),
          }),
    };
    const request = buildRequestRecord(
      {
        data: requestData.imdbId,
        season: requestData.season,
        from: { id: query.from.id, username: query.from.username },
        message: { date: message.date },
      },
      logChannel
    );
    const existing = await store.getRow(request);
    if (existing) {
      await this.joinExistingRequest(query, existing, context, requestData.type);
    } else {
      const found = await findMetadata(metadata, requestData.imdbId, [requestData.type]);
      const enrichedRequest = availableMetadata(found)
        ? { ...request, ...metadataToRequestUpdate(found) }
        : request;
      await this.createRequest(enrichedRequest, context);
    }
  }

  /**
   * Navigazione tra scheda della serie, griglia e scheda della stagione. I passaggi successivi
   * al primo modificano lo stesso messaggio per non lasciare in chat schede ancora cliccabili.
   */
  private async navigate(
    message: NonNullable<CallbackQuery['message']>,
    action: string
  ): Promise<boolean> {
    const chatId = message.chat.id;
    const editMessageId = message.message_id;
    const card = action.match(/^sc:(tt\d+)(?::(back|pick))?$/);
    if (card) {
      const [, imdbId, mode] = card;
      if (mode === 'pick') {
        await showSeasonPicker(this.dependencies, { chatId, imdbId, editMessageId });
      } else if (mode === 'back') {
        await showSeriesCard(this.dependencies, { chatId, imdbId, editMessageId });
      } else {
        // La scheda IMDb resta nello storico; la scheda Plex parte come nuovo messaggio.
        await this.clearKeyboard(chatId, editMessageId);
        await showSeriesCard(this.dependencies, { chatId, imdbId });
      }
      return true;
    }
    const season = action.match(/^ss:(tt\d+):(\d+)$/);
    if (season) {
      await showSeasonCard(this.dependencies, {
        chatId,
        imdbId: season[1],
        season: Number(season[2]),
        editMessageId,
      });
      return true;
    }
    // Pulsanti legacy "Nuovi episodi" e "Nuova stagione": il riferimento al log viene ignorato.
    const legacySeason = action.match(/^season:update:(tt\d+):(\d+)(?::\d+)?$/);
    if (legacySeason) {
      await this.clearKeyboard(chatId, editMessageId);
      await showSeasonCard(this.dependencies, {
        chatId,
        imdbId: legacySeason[1],
        season: Number(legacySeason[2]),
      });
      return true;
    }
    const otherSeason = action.match(/^season:start:(tt\d+)(?::\d+)?$/);
    if (otherSeason) {
      await this.clearKeyboard(chatId, editMessageId);
      await this.dependencies.api.sendMessage(chatId, template.seasonPrompt(otherSeason[1]), {
        reply_markup: { force_reply: true },
      });
      return true;
    }
    return false;
  }

  /**
   * Contenuto intero già presente alla conferma. Per un film il tentativo viene registrato come
   * già soddisfatto; per una serie (pulsante legacy o serie aggiunta nel frattempo) si torna alla
   * scheda Plex, da cui l'utente può chiedere stagioni o episodi.
   */
  private async reportPresent(
    chatId: number,
    query: CallbackQuery,
    requestData: RequestData,
    availability: AvailabilityResult
  ): Promise<void> {
    if (requestData.type === 'series') {
      await showSeriesCard(this.dependencies, { chatId, imdbId: requestData.imdbId, availability });
      return;
    }
    await logSatisfiedRequest(this.dependencies, query, requestData.imdbId, availability);
    const details = formatAvailability(availability);
    await this.dependencies.api.sendMessage(
      chatId,
      `${template.requestNotForwarded} ${details.charAt(0).toLowerCase()}${details.slice(1)}`,
      template.newRequestKeyboard
    );
  }

  private isLogChannel(chatId: number): boolean {
    return chatId === Number(this.dependencies.logChannel);
  }

  private requestData(query: CallbackQuery): RequestData | undefined {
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
  }

  private clearKeyboard(chatId: number, messageId: number): Promise<void> {
    return clearInlineKeyboard(this.dependencies.api, chatId, messageId);
  }

  private async createRequest(request: RequestRecord, context: SubmissionContext): Promise<void> {
    const { api, logChannel, store } = this.dependencies;
    const { chatId, unverified } = context;
    await store.saveRequest(request);
    const creation =
      request.season === undefined
        ? template.creation
        : template.seasonCreation(formatSeason(request.season));
    await api.sendMessage(
      chatId,
      this.withPlexWarning(creation, unverified),
      template.newRequestKeyboard
    );
    const logMessage = await api.sendMessage(
      logChannel,
      formatLogMessage(request, { ...context, users: 1 }),
      template.keyboards.log
    );
    await store.updateRequest(request, {
      chat_id: String(logMessage.chat.id),
      msg_id: String(logMessage.message_id),
    });
  }

  private async joinExistingRequest(
    query: CallbackQuery,
    existing: RequestRecord,
    context: SubmissionContext,
    type: ContentType
  ): Promise<void> {
    const { api, store } = this.dependencies;
    const { chatId, unverified } = context;
    const users = requesterIds(existing.users);
    const userId = query.from.id;
    const requestedAgo = formatRequestAge(existing.timestamp);
    if (users.includes(String(userId))) {
      await api.sendMessage(
        chatId,
        this.withPlexWarning(
          `${this.requestSubject(existing)} è già stato richiesto ${requestedAgo}.\nFai già parte della lista di utenti che verranno avvisati quando la richiesta verrà gestita.`,
          unverified
        ),
        template.newRequestKeyboard
      );
      return;
    }
    await store.addUser(existing, userId);
    // Il completamento dei metadati non deve mai bloccare l'aggiunta a una richiesta esistente.
    await completeMissingMetadata(existing, [type], this.dependencies);
    await api.sendMessage(
      chatId,
      this.withPlexWarning(this.joinedUserMessage(existing, requestedAgo), unverified),
      template.newRequestKeyboard
    );
    if (existing.msg_id && existing.chat_id) {
      await api.editMessageText(
        existing.chat_id,
        Number(existing.msg_id),
        formatLogMessage(existing, { ...context, users: users.length + 1 }),
        template.keyboards.log
      );
    }
  }

  private joinedUserMessage(request: RequestRecord, requestedAgo: string): string {
    const subject = this.requestSubject(request).toLocaleLowerCase('it-IT');
    return request.status === 'attesa'
      ? `Qualcuno ha già richiesto ${subject} ${requestedAgo}.\nLa richiesta è ancora in attesa e potrebbe richiedere un po' di tempo.\n\nTi notificherò quando verrà gestita.`
      : `Qualcuno ha già richiesto ${subject} ${requestedAgo}.\nAvviserò anche te quando la richiesta verrà gestita. 👍🏻`;
  }

  private requestSubject(request: RequestRecord): string {
    return request.season === undefined
      ? 'Questo contenuto'
      : `La stagione ${formatSeason(request.season)}`;
  }

  private withPlexWarning(message: string, unverified: boolean): string {
    return unverified ? `${message}${template.plexUnverifiedSuffix}` : message;
  }

  private async closeRequest(query: CallbackQuery): Promise<void> {
    const message = query.message;
    if (!message || !('text' in message) || !message.text) {
      return;
    }
    const requestKey = requestKeyFromLog(message.text);
    if (!requestKey) {
      return;
    }
    const request = await this.dependencies.store.getRow(requestKey);
    if (!request) {
      return;
    }
    const changed = await this.applyStatusChange(query, request, message.text);
    if (changed) {
      await this.notifyRequesters(query.data, request);
    }
  }

  private async applyStatusChange(
    query: CallbackQuery,
    request: RequestRecord,
    currentText: string
  ): Promise<boolean> {
    const transition = statusTransitions[query.data ?? ''];
    const message = query.message;
    if (!transition || !message || new RegExp(transition.label, 'i').test(currentText)) {
      return false;
    }
    const updated = currentText.replace(/📨 nuova|⏸ in attesa/gi, transition.label);
    const options = transition.status === 'attesa' ? template.keyboards.log : undefined;
    await this.dependencies.api.editMessageText(
      message.chat.id,
      message.message_id,
      updated,
      options
    );
    await this.dependencies.store.updateRequest(request, { status: transition.status });
    return true;
  }

  private async notifyRequesters(
    action: string | undefined,
    request: RequestRecord
  ): Promise<void> {
    const messageBuilders: Record<string, (id: string, seasonCode?: string) => string> = {
      stall: template.stall,
      deny: template.deny,
    };
    const seasonCode = request.season === undefined ? undefined : formatSeason(request.season);
    const message = (messageBuilders[action ?? ''] ?? template.success)(request.id, seasonCode);
    // Solo il completamento invita a ripartire: gli esiti negativi restano senza pulsante.
    const isCompletion = action !== 'stall' && action !== 'deny';
    const options = isCompletion
      ? { parse_mode: 'MarkdownV2' as const, ...template.newRequestKeyboard }
      : { parse_mode: 'MarkdownV2' as const };
    await Promise.all(
      requesterIds(request.users).map((userId) =>
        this.dependencies.api.sendMessage(Number(userId), message, options)
      )
    );
  }
}

/** Espone una funzione semplice, mantenendo incapsulati i metodi di supporto della classe. */
export const createCallbackQueryHandler = (dependencies: HandlerDependencies) => {
  const handler = new CallbackQueryHandler(withDefaultDependencies(dependencies));
  return handler.handle.bind(handler);
};
