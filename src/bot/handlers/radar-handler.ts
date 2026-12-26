import type { CallbackQuery, Message } from 'grammy/types';
import { isAdminChatMessage, isBotAdministrator, isForAnotherBot } from '../admin-access';
import { logCallbackFailure, rejectNonAdministrator } from '../callback-feedback';
import type { Radar } from '../radar/radar';
import { listButtons, numberButtons } from '../radar/radar-buttons';
import { isMessageNotModified } from '../telegram-messages';
import type { TelegramApi } from '../types';

interface RadarDependencies {
  api: TelegramApi;
  logChannel: string;
  /** Assente senza TMDB, senza Plex o fuori da Cloudflare. */
  radar?: Radar;
}

const commands = {
  uscite: { kind: 'week', text: 'Guardo quali serie escono nei prossimi sette giorni.' },
  tendenze: { kind: 'month', text: 'Guardo quali titoli di successo mancano su Plex.' },
} as const;

const reply = async (name: keyof typeof commands, radar?: Radar): Promise<string> => {
  if (!radar) {
    return 'Questo messaggio non è attivo; servono TMDB e Plex configurati.';
  }
  const { kind, text } = commands[name];
  return (await radar.ask(kind))
    ? `${text} Tra qualche minuto trovi qui il messaggio.`
    : 'TMDB è spento, quindi non posso prepararlo. Puoi riaccenderlo da /credits.';
};

/** `/uscite` e `/tendenze` valgono solo nel canale di chi gestisce il bot. */
export const handleRadarCommand = async (
  message: Message,
  deps: RadarDependencies
): Promise<boolean> => {
  const match = message.text?.match(/^\/(uscite|tendenze)(?:@(\w+))?\s*$/i);
  if (!match) {
    return false;
  }
  if (!(await isForAnotherBot(deps.api, match[2])) && (await isAdminChatMessage(message, deps))) {
    const name = match[1].toLowerCase() as keyof typeof commands;
    await deps.api.sendMessage(message.chat.id, await reply(name, deps.radar));
  }
  return true;
};

const answer = async (api: TelegramApi, id: string, text?: string, show_alert = false) => {
  try {
    await api.answerCallbackQuery(id, { text, show_alert });
  } catch (error) {
    logCallbackFailure('acknowledge', error);
  }
};

export const handleRadarCallback = async (
  query: CallbackQuery,
  deps: RadarDependencies
): Promise<boolean> => {
  const [, action, id, index] =
    query.data?.match(/^rd:(open|close|hide|show):(\w{1,16})(?::(\d{1,2}))?$/) ?? [];
  if (!action || !query.message) {
    return false;
  }
  const { api, radar, logChannel } = deps;
  const { chat, message_id: messageId } = query.message;
  if (String(chat.id) !== logChannel || !(await isBotAdministrator(query.from, deps))) {
    await rejectNonAdministrator(api, query.id);
    return true;
  }
  const list = radar?.store.list;
  if (!radar || list?.id !== id) {
    await answer(
      api,
      query.id,
      'Questo elenco è vecchio. Scrivi /tendenze per quello nuovo.',
      true
    );
    return true;
  }
  const item = index === undefined ? undefined : list.items[Number(index)];
  if (item && (action === 'hide' || action === 'show')) {
    radar.store.hide(item.key, action === 'hide');
    const title = [...item.title].slice(0, 80).join('');
    await answer(
      api,
      query.id,
      action === 'hide' ? `Non ti propongo più ${title}.` : `${title} può tornare nell’elenco.`
    );
  } else {
    await answer(api, query.id);
  }
  try {
    await api.editMessageReplyMarkup(chat.id, messageId, {
      reply_markup:
        action === 'close' ? listButtons(list) : numberButtons(list, radar.store.hidden()),
    });
  } catch (error) {
    if (!isMessageNotModified(error)) {
      throw error;
    }
  }
  return true;
};
