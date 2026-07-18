import type { Message } from 'grammy/types';
import {
  formatRequestList,
  formatSeason,
  parseSeason,
  requesterIds,
  statusLabel,
} from '../../domain/request';
import { findContent, FindContent, ContentType } from '../../infrastructure/imdb';
import * as template from '../templates';
import type { HandlerDependencies } from '../types';
import { disabledPlexAvailability } from '../../domain/plex-availability';
import { formatAvailability, formatSeasonCoverage } from '../../domain/plex-format';

interface MessageHandlerDependencies extends HandlerDependencies {
  /** Punto di sostituzione usato dai test per evitare chiamate IMDb reali. */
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

/** Riconosce un comando Telegram anche quando contiene il suffisso @nome_bot. */
const isCommand = (text: string, command: string): boolean =>
  new RegExp(`^/${command}(?:@\\w+)?(?:\\s|$)`, 'i').test(text);

const confirmationOptions = (type: ContentType, imdbId: string) => ({
  reply_markup: {
    inline_keyboard: [
      [{ text: '✅ Richiedi', callback_data: `${type}:${imdbId}` }],
      ...(type === 'series'
        ? [[{ text: '📺 Richiedi una stagione', callback_data: `season:start:${imdbId}` }]]
        : []),
      [{ text: '❌ Non cerco questo', callback_data: `retry ${type}` }],
    ],
  },
});

/** Cerca il contenuto e presenta all'utente un risultato confermabile. */
const sendSearchResult = async (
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
    const options =
      type === 'series'
        ? {
            reply_markup: {
              inline_keyboard: [
                [
                  {
                    text: '📺 Richiedi una stagione',
                    callback_data: `season:start:${result}`,
                  },
                ],
              ],
            },
          }
        : undefined;
    if (options) {
      await dependencies.api.sendMessage(
        message.chat.id,
        formatAvailability(availability),
        options
      );
    } else {
      await dependencies.api.sendMessage(message.chat.id, formatAvailability(availability));
    }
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
  const match = text.match(/^\/resend(?:@\w+)?\s+(tt\d+)(?:\s+(.+?))?\s*$/i);
  if (!match) {
    return;
  }
  const imdbId = match[1];
  const season = match[2] === undefined ? undefined : parseSeason(match[2]);
  if (match[2] !== undefined && season === undefined) {
    return;
  }
  const id = `imdb.com/title/${imdbId}`;
  const found = await dependencies.store.getRow({ id, season });
  if (!found) {
    return;
  }
  const logMessage = await dependencies.api.sendMessage(
    dependencies.logChannel,
    `Creatore: @${found.madeby}\nRichiede: ${found.id}${season === undefined ? '' : `\nStagione: ${formatSeason(season)}`}\nUtenti in attesa: ${requesterIds(found.users).length}\nStato: ${statusLabel(found.status)}`,
    template.keyboards.log
  );
  await dependencies.store.updateRequest(
    { id, season },
    { chat_id: String(logMessage.chat.id), msg_id: String(logMessage.message_id) }
  );
};

/** Invia la cronologia dell'utente senza esporre dettagli dello storage. */
const listRequests = async (
  message: Message,
  dependencies: MessageHandlerDependencies
): Promise<void> => {
  if (!message.from) {
    return;
  }
  const rows = await dependencies.store.getRowsByUser(message.from.id);
  const body = rows.length
    ? `${template.myRequests.header}\n\n${formatRequestList(rows)}`
    : template.myRequests.empty;
  await dependencies.api.sendMessage(message.chat.id, body, {
    link_preview_options: { is_disabled: true },
  });
};

const showRequestMenu = async (
  message: Message,
  dependencies: MessageHandlerDependencies
): Promise<void> => {
  await dependencies.api.sendMessage(message.chat.id, template.start, {
    parse_mode: 'MarkdownV2',
    reply_markup: {
      one_time_keyboard: true,
      resize_keyboard: true,
      keyboard: [[{ text: 'Film' }, { text: 'Serie TV' }]],
    },
  });
};

const askForTitle = async (
  message: Message,
  dependencies: MessageHandlerDependencies
): Promise<void> => {
  const prompt = message.text === 'Film' ? 'del film' : 'della serie TV';
  await dependencies.api.sendMessage(message.chat.id, `Ok, qual è il titolo ${prompt}?`, {
    reply_markup: { force_reply: true },
  });
};

/** Deduce il tipo dalla domanda originale del bot, non dal testo libero dell'utente. */
const contentTypeFromReply = (message: Message): ContentType | undefined => {
  const prompt = message.reply_to_message?.text;
  if (!prompt || message.reply_to_message?.from?.is_bot === false) {
    return undefined;
  }
  if (/serie/i.test(prompt)) {
    return 'series';
  }
  return /film/i.test(prompt) ? 'movie' : undefined;
};

const seasonImdbIdFromReply = (message: Message): string | undefined => {
  const prompt = message.reply_to_message?.text;
  if (!prompt || message.reply_to_message?.from?.is_bot === false) {
    return undefined;
  }
  return prompt.match(/Quale stagione vuoi richiedere per imdb\.com\/title\/(tt\d+)/i)?.[1];
};

const sendSeasonConfirmation = async (
  message: Message,
  imdbId: string,
  dependencies: MessageHandlerDependencies
): Promise<void> => {
  const season = parseSeason(message.text ?? '');
  if (season === undefined) {
    await dependencies.api.sendMessage(
      message.chat.id,
      `${template.invalidSeason}\n\n${template.seasonPrompt(imdbId)}`,
      { reply_markup: { force_reply: true } }
    );
    return;
  }
  const availability = await (dependencies.plex ?? disabledPlexAvailability).find(imdbId, 'series');
  const seasonCode = formatSeason(season);
  await dependencies.api.sendMessage(
    message.chat.id,
    `${formatSeasonCoverage(availability, season)}\n\nVuoi inoltrare la richiesta per ${seasonCode}?\nimdb.com/title/${imdbId}`,
    {
      reply_markup: {
        inline_keyboard: [
          [
            {
              text: `✅ Richiedi/aggiorna ${seasonCode}`,
              callback_data: `series-season:${imdbId}:${season}`,
            },
          ],
          [{ text: '✏️ Cambia stagione', callback_data: `season:start:${imdbId}` }],
        ],
      },
    }
  );
};

/** Compone l'handler mantenendo iniettate tutte le dipendenze esterne. */
export const createMessageHandler = (dependencies: MessageHandlerDependencies) => {
  const { api } = dependencies;

  return async (message: Message): Promise<void> => {
    const text = message.text ?? '';
    if (isCommand(text, 'start') || isCommand(text, 'help')) {
      await showRequestMenu(message, dependencies);
      return;
    }
    if (text === 'Film' || text === 'Serie TV') {
      await askForTitle(message, dependencies);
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
    const seasonImdbId = seasonImdbIdFromReply(message);
    if (seasonImdbId) {
      await sendSeasonConfirmation(message, seasonImdbId, dependencies);
      return;
    }
    const replyContentType = contentTypeFromReply(message);
    if (replyContentType) {
      await sendSearchResult(message, replyContentType, dependencies);
      return;
    }
    if (/\/resend (.+)/i.test(text)) {
      await resendToLogChannel(text, dependencies);
      return;
    }
    if (isCommand(text, 'richieste')) {
      await listRequests(message, dependencies);
      return;
    }
    if (isCommand(text, 'dona')) {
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
