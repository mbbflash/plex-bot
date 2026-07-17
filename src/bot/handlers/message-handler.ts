import type { Message } from 'grammy/types';
import { formatRequestList, statusLabel } from '../../domain/request';
import { findContent, FindContent, ContentType } from '../../infrastructure/imdb';
import * as template from '../templates';
import type { HandlerDependencies } from '../types';
import { disabledPlexAvailability } from '../../domain/plex-availability';
import { formatAvailability } from '../../domain/plex-format';

interface MessageHandlerDependencies extends HandlerDependencies {
  findContent?: FindContent;
}

const retryPrompts: Record<ContentType, { confirm: string; retry: string }> = {
  movie: {
    confirm: 'Vuoi richiedere questo film?',
    retry:
      "Non mi viene in mente nessun film con questo titolo 🤔. Puoi provare a correggere il nome o specificarne l'anno? (scrivimi ora il nome corretto)",
  },
  series: {
    confirm: 'Vuoi richiedere questa serie?',
    retry:
      "Non mi viene in mente nessuna serie con questo titolo 🤔. Puoi provare a correggere il nome o specificarne l'anno? (scrivimi ora il nome corretto)",
  },
};

const confirmationOptions = (type: ContentType, imdbId: string) => ({
  reply_markup: {
    inline_keyboard: [
      [{ text: '✅ Richiedi', callback_data: `${type}:${imdbId}` }],
      [{ text: '❌ Non cerco questo', callback_data: `retry ${type}` }],
    ],
  },
});

const searchContent = async (
  message: Message,
  type: ContentType,
  dependencies: MessageHandlerDependencies
): Promise<void> => {
  await dependencies.api.sendMessage(message.chat.id, template.searchProgress);
  const lookup = dependencies.findContent ?? findContent;
  const title = message.text ?? '';
  const result = await lookup(title, type);
  const prompt = retryPrompts[type];
  if (!result) {
    await dependencies.api.sendMessage(message.chat.id, prompt.retry, {
      reply_markup: { force_reply: true },
    });
    return;
  }
  const availability = await (dependencies.plex ?? disabledPlexAvailability).find(result, type, {
    title,
  });
  if (availability.status === 'present') {
    await dependencies.api.sendMessage(message.chat.id, formatAvailability(availability));
    return;
  }
  const warning = availability.status === 'unknown' ? `${template.plexUnknown}\n\n` : '';
  await dependencies.api.sendMessage(
    message.chat.id,
    `${warning}${prompt.confirm}\nimdb.com/title/${result}`,
    confirmationOptions(type, result)
  );
};

const resendToLogChannel = async (
  text: string,
  dependencies: MessageHandlerDependencies
): Promise<void> => {
  const imdbId = text.match(/\/resend (.+)/i)?.[1];
  if (!imdbId) {
    return;
  }
  const id = `imdb.com/title/${imdbId}`;
  const found = await dependencies.store.getRow({ id });
  if (!found) {
    return;
  }
  const logMessage = await dependencies.api.sendMessage(
    dependencies.logChannel,
    `Creatore: @${found.madeby}\nRichiede: ${found.id}\nUtenti in attesa: ${found.users.split('&').length}\nStato: ${statusLabel(found.status)}`,
    template.keyboards.log
  );
  await dependencies.store.updateRequest(
    { id },
    { chat_id: String(logMessage.chat.id), msg_id: String(logMessage.message_id) }
  );
};

const listRequests = async (
  message: Message,
  dependencies: MessageHandlerDependencies
): Promise<void> => {
  if (!message.from) {
    return;
  }
  const rows = await dependencies.store.getRowsByUser(message.from.id);
  const body = rows.length
    ? `${template.myRequests.header}\n\n${formatRequestList(rows, dependencies.timeFormat)}`
    : template.myRequests.empty;
  await dependencies.api.sendMessage(message.chat.id, body, {
    link_preview_options: { is_disabled: true },
  });
};

export const createMessageHandler = (dependencies: MessageHandlerDependencies) => {
  const { api } = dependencies;

  return async (message: Message): Promise<void> => {
    const text = message.text ?? '';
    if (/\/start|\/help/.test(text)) {
      await api.sendMessage(message.chat.id, template.start, {
        parse_mode: 'MarkdownV2',
        reply_markup: {
          one_time_keyboard: true,
          resize_keyboard: true,
          keyboard: [[{ text: 'Film' }, { text: 'Serie TV' }]],
        },
      });
      return;
    }
    if (text === 'Film' || text === 'Serie TV') {
      const subject = text === 'Film' ? 'film' : 'serie TV';
      await api.sendMessage(
        message.chat.id,
        `Ok, qual è il titolo ${subject === 'film' ? 'del' : 'della'} ${subject}?`,
        {
          reply_markup: { force_reply: true },
        }
      );
      return;
    }
    if (text === 'Non è questo film' || text === 'Non è questa serie') {
      const subject = text === 'Non è questo film' ? 'del film' : 'della serie';
      await api.sendMessage(
        message.chat.id,
        `Forse ho sbagliato 🤔. Puoi provare a correggere il nome ${subject} o specificarne l'anno? (scrivimi ora il nome corretto)`,
        { reply_markup: { force_reply: true } }
      );
      return;
    }
    if (message.reply_to_message?.text) {
      if (message.reply_to_message.from?.is_bot === false) {
        return;
      }
      if (/serie/.test(message.reply_to_message.text)) {
        await searchContent(message, 'series', dependencies);
      } else if (/film/.test(message.reply_to_message.text)) {
        await searchContent(message, 'movie', dependencies);
      }
      return;
    }
    if (/\/resend (.+)/i.test(text)) {
      await resendToLogChannel(text, dependencies);
      return;
    }
    if (/^\/richieste/i.test(text)) {
      await listRequests(message, dependencies);
      return;
    }
    if (/\/dona/i.test(text)) {
      await api.sendMessage(message.chat.id, template.donate, {
        link_preview_options: { is_disabled: true },
        parse_mode: 'MarkdownV2',
        reply_markup: {
          inline_keyboard: [[{ text: 'PayPal', url: 'https://example.invalid/donazione' }]],
        },
      });
      return;
    }
    await api.sendMessage(
      message.chat.id,
      'Non riconosco questo comando. Per avviare una nuova richiesta premi qui:\n\n👉🏻 /start'
    );
  };
};
