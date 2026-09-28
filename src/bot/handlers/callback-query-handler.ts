/* eslint-disable max-lines -- This coordinator intentionally keeps the complete callback workflow together. */
import type { CallbackQuery } from 'grammy/types';
import {
  buildRequestRecord,
  formatRequestAge,
  formatSeason,
  requesterIds,
  statusLabel,
  RequestRecord,
  RequestStatus,
} from '../../domain/request';
import type { LocalizedContentMetadata } from '../../domain/content-metadata';
import type { ContentType } from '../../domain/content-type';
import {
  extractImdbId,
  formatItalianImdbUrl,
  formatLegacyRequestId,
} from '../../domain/imdb-identity';
import {
  AvailabilityResult,
  disabledPlexAvailability,
  PlexContentType,
  plexCheckOptions,
} from '../../domain/plex-availability';
import { formatAvailability, formatSeasonCoverage } from '../../domain/plex-format';
import { seasonRequestKind } from '../../domain/series-overview';
import {
  availableMetadata,
  hasCompleteMetadata,
  mergeMissingMetadata,
  metadataToRequestUpdate,
} from '../../domain/request-metadata';
import { imdbMetadataProvider } from '../../infrastructure/imdb';
import { logSatisfiedRequest } from '../satisfied-log';
import { showSeasonCard, showSeasonPicker, showSeriesCard } from '../series-card';
import * as template from '../templates';
import { searchQuestion, startMenuOptions, startSelection } from '../start-menu';
import type { HandlerDependencies } from '../types';
import { handleRequestHistoryCallback } from './request-history-handler';

/** Testo grammaticale usato quando l'utente rifiuta il primo risultato IMDb. */
const retrySubjects: Record<string, string> = {
  'retry series': 'della serie',
  'retry movie': 'del film',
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

const requestKeyFromLog = (text: string): Pick<RequestRecord, 'id' | 'season'> | undefined => {
  const imdbId = extractImdbId(text);
  if (!imdbId) {
    return undefined;
  }
  const season = text.match(/Stagione:\s*S(\d+)/i)?.[1];
  return {
    id: formatLegacyRequestId(imdbId),
    ...(season === undefined ? {} : { season: Number(season) }),
  };
};

interface RequestData {
  imdbId: string;
  type: PlexContentType;
  season?: number;
}

interface SubmissionContext {
  chatId: number;
  unverified: boolean;
  coverage?: string;
  /** Tipo della richiesta stagionale riportato all'admin. */
  kind?: string;
}

/** Coordina le callback dei pulsanti utente e del pannello amministrativo. */
export class CallbackQueryHandler {
  constructor(private readonly dependencies: HandlerDependencies) {}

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
      await this.deleteCallbackMessage(message.chat.id, message.message_id);
      await api.sendMessage(message.chat.id, searchQuestion(selectedType), {
        reply_markup: { force_reply: true },
      });
      return;
    }
    const retrySubject = retrySubjects[action];
    if (retrySubject) {
      await this.deleteCallbackMessage(message.chat.id, message.message_id);
      await this.sendRetryPrompt(message.chat.id, retrySubject);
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
    const { api, logChannel, store } = this.dependencies;
    const message = query.message;
    if (!message) {
      return;
    }
    if (!query.from.username) {
      await api.sendMessage(query.from.id, template.missingName, { parse_mode: 'MarkdownV2' });
      return;
    }
    await this.clearCallbackKeyboard(message.chat.id, message.message_id);
    await api.sendMessage(message.chat.id, template.submitProgress);
    // La conferma stagionale segue da vicino il controllo mostrato all'utente: la cache degli
    // esiti viene ignorata per rileggere gli episodi, senza ricaricare l'inventario.
    const plex = this.dependencies.plex ?? disabledPlexAvailability;
    const availability = await plex.find(
      requestData.imdbId,
      requestData.type,
      plexCheckOptions(
        this.dependencies.metadata ?? imdbMetadataProvider,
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
      const metadata = await this.findMetadata(requestData.imdbId, requestData.type);
      const enrichedRequest = availableMetadata(metadata)
        ? { ...request, ...metadataToRequestUpdate(metadata) }
        : request;
      await this.createRequest(query, enrichedRequest, context);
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
        await this.clearCallbackKeyboard(chatId, editMessageId);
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
      await this.clearCallbackKeyboard(chatId, editMessageId);
      await showSeasonCard(this.dependencies, {
        chatId,
        imdbId: legacySeason[1],
        season: Number(legacySeason[2]),
      });
      return true;
    }
    const otherSeason = action.match(/^season:start:(tt\d+)(?::\d+)?$/);
    if (otherSeason) {
      await this.clearCallbackKeyboard(chatId, editMessageId);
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

  private async sendRetryPrompt(chatId: number, subject: string): Promise<void> {
    await this.dependencies.api.sendMessage(
      chatId,
      `Oops! Devo essermi sbagliato 🤔.\n\nPuoi provare a correggere il nome ${subject} o specificarne l'anno? (scrivimi ora il nome corretto)`,
      { reply_markup: { force_reply: true } }
    );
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
      return { type: match[1] as PlexContentType, imdbId: match[2] };
    }
    const legacy = query.data?.match(/^tt\d+$/)?.[0];
    if (!legacy) {
      return undefined;
    }
    const text = query.message && 'text' in query.message ? (query.message.text ?? '') : '';
    return { imdbId: legacy, type: /serie/i.test(text) ? 'series' : 'movie' };
  }

  /** La rimozione della tastiera è best effort: Telegram può aver già modificato il messaggio. */
  private async deleteCallbackMessage(chatId: number, messageId: number): Promise<void> {
    try {
      await this.dependencies.api.editMessageReplyMarkup(chatId, messageId, {
        reply_markup: { inline_keyboard: [] },
      });
    } catch {
      // Nessuna azione necessaria: l'interfaccia utente è già nello stato desiderato.
    }
  }

  /** Conserva la conferma come cronologia, rimuovendo soltanto i pulsanti non più validi. */
  private async clearCallbackKeyboard(chatId: number, messageId: number): Promise<void> {
    try {
      await this.dependencies.api.editMessageReplyMarkup(chatId, messageId, {
        reply_markup: { inline_keyboard: [] },
      });
    } catch {
      // Keep the message as history even if Telegram cannot clear its keyboard.
    }
  }

  private async createRequest(
    query: CallbackQuery,
    request: RequestRecord,
    context: SubmissionContext
  ): Promise<void> {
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
      this.logText(request, 1, context),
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
    await this.completeMissingMetadata(existing, type);
    await api.sendMessage(
      chatId,
      this.withPlexWarning(this.joinedUserMessage(existing, requestedAgo), unverified),
      template.newRequestKeyboard
    );
    if (existing.msg_id && existing.chat_id) {
      await api.editMessageText(
        existing.chat_id,
        Number(existing.msg_id),
        this.logText(existing, users.length + 1, context),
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

  private logText(
    request: RequestRecord,
    users: number,
    { coverage, kind }: Pick<SubmissionContext, 'coverage' | 'kind'>
  ): string {
    const season =
      request.season === undefined ? '' : `\nStagione: ${formatSeason(request.season)}`;
    const type = kind ? `\nTipo: ${kind}` : '';
    const snapshot = coverage ? `\nCopertura Plex:\n${coverage}` : '';
    return `Creatore: @${request.madeby}\nRichiede: ${formatItalianImdbUrl(request.id)}${season}${type}${snapshot}\nUtenti in attesa: ${users}\nStato: ${statusLabel(request.status)}`;
  }

  private withPlexWarning(message: string, unverified: boolean): string {
    return unverified ? `${message}${template.plexUnverifiedSuffix}` : message;
  }

  private async completeMissingMetadata(existing: RequestRecord, type: ContentType): Promise<void> {
    if (hasCompleteMetadata(existing)) {
      return;
    }
    const metadata = await this.findMetadata(existing.id, type);
    if (!availableMetadata(metadata)) {
      return;
    }
    try {
      await this.dependencies.store.updateMetadata(
        existing,
        mergeMissingMetadata(existing, metadata)
      );
    } catch {
      // Metadata enrichment must never block joining an existing request.
    }
  }

  private async findMetadata(imdbId: string, type: ContentType): Promise<LocalizedContentMetadata> {
    try {
      return await (this.dependencies.metadata ?? imdbMetadataProvider).find(imdbId, type);
    } catch {
      return { status: 'unavailable' };
    }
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
  const handler = new CallbackQueryHandler(dependencies);
  return handler.handle.bind(handler);
};
