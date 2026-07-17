import moment from 'moment';
import type { CallbackQuery } from 'grammy/types';
import { rowBuilder, statusLabel, RequestRecord, RequestStatus } from '../../domain/request';
import * as template from '../templates';
import type { HandlerDependencies } from '../types';
import { disabledPlexAvailability, PlexContentType } from '../../domain/plex-availability';
import { formatAvailability } from '../../domain/plex-format';

const retrySubjects: Record<string, string> = {
  'retry series': 'della serie',
  'retry movie': 'del film',
};

interface SubmissionContext {
  chatId: number;
  unverified: boolean;
}

export class CallbackQueryHandler {
  constructor(private readonly dependencies: HandlerDependencies) {}

  async handle(query: CallbackQuery): Promise<void> {
    const { api, logChannel, store, timeFormat } = this.dependencies;
    await api.answerCallbackQuery(query.id);
    const message = query.message;
    if (!message) {
      return;
    }
    if (!query.from.username) {
      await api.sendMessage(query.from.id, template.missingName, { parse_mode: 'MarkdownV2' });
      return;
    }
    if (message.chat.id === Number(logChannel)) {
      await this.closeRequest(query);
      return;
    }

    const retrySubject = retrySubjects[query.data ?? ''];
    if (retrySubject) {
      await this.clearCallbackKeyboard(message.chat.id, message.message_id);
      await api.sendMessage(
        message.chat.id,
        `Oops! Devo essermi sbagliato 🤔.\n\nPuoi provare a correggere il nome ${retrySubject} o specificarne l'anno? (scrivimi ora il nome corretto)`,
        { reply_markup: { force_reply: true } }
      );
      return;
    }

    const requestData = this.requestData(query);
    if (!requestData) {
      return;
    }
    await this.clearCallbackKeyboard(message.chat.id, message.message_id);
    await api.sendMessage(message.chat.id, template.submitProgress);
    const availability = await (this.dependencies.plex ?? disabledPlexAvailability).find(
      requestData.imdbId,
      requestData.type
    );
    if (availability.status === 'present') {
      await api.sendMessage(message.chat.id, formatAvailability(availability));
      return;
    }
    const unverified = availability.status === 'unknown';
    const request = rowBuilder({ ...query, data: requestData.imdbId }, logChannel, timeFormat);
    const existing = await store.getRow(request);
    if (existing) {
      await this.joinExistingRequest(query, existing, {
        chatId: message.chat.id,
        unverified,
      });
      return;
    }
    await this.createRequest(query, request, {
      chatId: message.chat.id,
      unverified,
    });
  }

  private requestData(query: CallbackQuery): { imdbId: string; type: PlexContentType } | undefined {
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
    await api.sendMessage(chatId, this.withPlexWarning(template.creation, unverified));
    const logMessage = await api.sendMessage(
      logChannel,
      `Creatore: @${query.from.username}\nRichiede: ${request.id}\nUtenti in attesa: 1\nStato: 📨 Nuova`,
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
    context: SubmissionContext
  ): Promise<void> {
    const { api, store, timeFormat } = this.dependencies;
    const { chatId, unverified } = context;
    const users = existing.users.split('&');
    const userId = query.from.id;
    const requestedAgo = moment(existing.timestamp, timeFormat).fromNow();
    if (users.includes(String(userId))) {
      await api.sendMessage(
        chatId,
        this.withPlexWarning(
          `Questo contenuto è già stato richiesto ${requestedAgo}.\nFai già parte della lista di utenti che verranno avvisati quando verrà aggiunto su Plex.`,
          unverified
        )
      );
      return;
    }
    await store.addUser(existing, userId);
    await api.sendMessage(
      chatId,
      this.withPlexWarning(this.joinedUserMessage(existing.status, requestedAgo), unverified)
    );
    if (existing.msg_id && existing.chat_id) {
      await api.editMessageText(
        existing.chat_id,
        Number(existing.msg_id),
        `Creatore: @${existing.madeby}\nRichiede: ${existing.id}\nUtenti in attesa: ${users.length + 1}\nStato: ${statusLabel(existing.status)}`,
        template.keyboards.log
      );
    }
  }

  private joinedUserMessage(status: RequestStatus | undefined, requestedAgo: string): string {
    return status === 'attesa'
      ? `Qualcuno ha già richiesto questo contenuto ${requestedAgo}.\nPurtroppo per adesso non è possibile trovare questo contenuto in rete.\n\nTi notificherò quando sarà disponibile ma potrebbe passare un po' di tempo.`
      : `Qualcuno ha già richiesto questo contenuto ${requestedAgo}.\nAvviserò anche te quando sarà disponibile su Plex. 👍🏻`;
  }

  private withPlexWarning(message: string, unverified: boolean): string {
    return unverified ? `${message}${template.plexUnverifiedSuffix}` : message;
  }

  private async closeRequest(query: CallbackQuery): Promise<void> {
    const message = query.message;
    if (!message || !('text' in message) || !message.text) {
      return;
    }
    const match = message.text.match(/imdb\.com\/title\/.+/i);
    if (!match) {
      return;
    }
    const request = await this.dependencies.store.getRow({ id: match[0] });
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
    const transitions: Record<string, { status: RequestStatus; label: string }> = {
      stall: { status: 'attesa', label: '⏸ In attesa' },
      success: { status: 'completata', label: '✅ completata' },
      deny: { status: 'declinata', label: '❌ declinata' },
    };
    const transition = transitions[query.data ?? ''];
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
    const messageBuilders: Record<string, (id: string) => string> = {
      stall: template.stall,
      deny: template.deny,
    };
    const message = (messageBuilders[action ?? ''] ?? template.success)(request.id);
    await Promise.all(
      request.users
        .split('&')
        .map((userId) =>
          this.dependencies.api.sendMessage(Number(userId), message, { parse_mode: 'MarkdownV2' })
        )
    );
  }
}

export const createCallbackQueryHandler = (dependencies: HandlerDependencies) => {
  const handler = new CallbackQueryHandler(dependencies);
  return handler.handle.bind(handler);
};
