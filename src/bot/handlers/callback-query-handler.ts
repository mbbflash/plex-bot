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
import { disabledPlexAvailability, PlexContentType } from '../../domain/plex-availability';
import {
  formatAvailability,
  formatSeasonCoverage,
  latestRegularSeason,
} from '../../domain/plex-format';
import {
  availableMetadata,
  hasCompleteMetadata,
  mergeMissingMetadata,
  metadataToRequestUpdate,
} from '../../domain/request-metadata';
import { imdbMetadataProvider } from '../../infrastructure/imdb';
import { logSatisfiedRequest, retractSatisfiedLog } from '../satisfied-log';
import { sendSeasonConfirmation } from '../season-confirmation';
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
  /** Log "già soddisfatta" da ritirare quando la richiesta stagionale viene confermata. */
  logMsgId?: number;
}

const optionalId = (value: string | undefined): number | undefined =>
  value === undefined ? undefined : Number(value);

interface SubmissionContext {
  chatId: number;
  unverified: boolean;
  coverage?: string;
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
    const seasonStart = action.match(/^season:start:(tt\d+)(?::(\d+))?$/);
    if (seasonStart) {
      await this.releaseSeasonKeyboard(message);
      await api.sendMessage(
        message.chat.id,
        template.seasonPrompt(seasonStart[1], optionalId(seasonStart[2])),
        { reply_markup: { force_reply: true } }
      );
      return;
    }
    const seasonUpdate = action.match(/^season:update:(tt\d+):(\d+)(?::(\d+))?$/);
    if (seasonUpdate) {
      await this.releaseSeasonKeyboard(message);
      await sendSeasonConfirmation(this.dependencies, {
        chatId: message.chat.id,
        imdbId: seasonUpdate[1],
        season: Number(seasonUpdate[2]),
        logMsgId: optionalId(seasonUpdate[3]),
      });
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
    const availability =
      requestData.season === undefined
        ? await plex.find(requestData.imdbId, requestData.type)
        : await plex.find(requestData.imdbId, requestData.type, { skipRecent: true });
    if (requestData.season === undefined && availability.status === 'present') {
      // Il log precede la risposta: il suo id viaggia nei pulsanti stagionali per il ritiro.
      const logMsgId = await logSatisfiedRequest(
        this.dependencies,
        query,
        requestData.imdbId,
        availability
      );
      const details = formatAvailability(availability);
      await api.sendMessage(
        message.chat.id,
        `${template.requestNotForwarded} ${details.charAt(0).toLowerCase()}${details.slice(1)}`,
        requestData.type === 'series'
          ? template.presentSeriesKeyboard(
              requestData.imdbId,
              latestRegularSeason(availability),
              logMsgId
            )
          : template.newRequestKeyboard
      );
      return;
    }
    const context: SubmissionContext = {
      chatId: message.chat.id,
      unverified: availability.status === 'unknown',
      coverage:
        requestData.season === undefined
          ? undefined
          : formatSeasonCoverage(availability, requestData.season),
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
    // Il ritiro segue l'esito: una richiesta stagionale smentisce il log "già soddisfatta".
    if (requestData.season !== undefined && requestData.logMsgId !== undefined) {
      await retractSatisfiedLog(this.dependencies, {
        imdbId: requestData.imdbId,
        season: requestData.season,
        userId: query.from.id,
        username: query.from.username,
        logMsgId: requestData.logMsgId,
      });
    }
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
    const seasonMatch = query.data?.match(/^series-season:(tt\d+):(\d+)(?::(\d+))?$/);
    if (seasonMatch) {
      const season = Number(seasonMatch[2]);
      return Number.isSafeInteger(season)
        ? {
            type: 'series',
            imdbId: seasonMatch[1],
            season,
            logMsgId: optionalId(seasonMatch[3]),
          }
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

  /**
   * Dopo una scelta stagionale conserva "Fai una nuova richiesta" quando il messaggio d'origine
   * lo contiene (esito "già disponibile"); negli altri casi, come la scheda, rimuove i pulsanti.
   */
  private async releaseSeasonKeyboard(
    message: NonNullable<CallbackQuery['message']>
  ): Promise<void> {
    const keepsNewRequest =
      'reply_markup' in message &&
      message.reply_markup?.inline_keyboard.some((row) =>
        row.some((button) => 'callback_data' in button && button.callback_data === 'start:new')
      );
    if (!keepsNewRequest) {
      await this.clearCallbackKeyboard(message.chat.id, message.message_id);
      return;
    }
    try {
      await this.dependencies.api.editMessageReplyMarkup(
        message.chat.id,
        message.message_id,
        template.newRequestKeyboard
      );
    } catch {
      // Best effort, come la rimozione dei pulsanti.
    }
  }

  private async createRequest(
    query: CallbackQuery,
    request: RequestRecord,
    context: SubmissionContext
  ): Promise<void> {
    const { api, logChannel, store } = this.dependencies;
    const { chatId, unverified, coverage } = context;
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
      this.logText(request, 1, coverage),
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
    const { chatId, unverified, coverage } = context;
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
        this.logText(existing, users.length + 1, coverage),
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

  private logText(request: RequestRecord, users: number, coverage?: string): string {
    const season =
      request.season === undefined ? '' : `\nStagione: ${formatSeason(request.season)}`;
    const snapshot = coverage ? `\nCopertura Plex:\n${coverage}` : '';
    return `Creatore: @${request.madeby}\nRichiede: ${formatItalianImdbUrl(request.id)}${season}${snapshot}\nUtenti in attesa: ${users}\nStato: ${statusLabel(request.status)}`;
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
