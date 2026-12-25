import type { CallbackQuery, InlineKeyboardButton, Message } from 'grammy/types';
import { botLink } from '../access-decisions';
import { isAdministratorMessage, isBotAdministrator } from '../admin-access';
import { acknowledgeCallback, rejectNonAdministrator } from '../callback-feedback';
import { isMessageNotModified } from '../telegram-messages';
import type { HandlerDependencies } from '../types';

type PanelDependencies = Pick<HandlerDependencies, 'api' | 'logChannel' | 'tmdb'>;

const button = (text: string, action: string): InlineKeyboardButton[] => [
  { text, callback_data: `tm:${action}` },
];

const panel = async ({ tmdb }: PanelDependencies) => {
  if (!tmdb) {
    return {
      text: 'TMDB non è configurato, quindi il bot cerca solo su IMDb. Per usarlo servono il token e il logo nella configurazione.',
      keyboard: [button('Chiudi', 'close')],
    };
  }
  return (await tmdb.enabled())
    ? {
        text: 'TMDB è attivo.\n\nIl bot cerca su IMDb e chiede a TMDB solo le stagioni uscite di una serie, oppure un titolo che IMDb non trova.',
        keyboard: [button('Disattiva TMDB', 'off'), button('Chiudi', 'close')],
      }
    : {
        text: 'TMDB è disattivato.\n\nIl bot usa solo IMDb, quindi non sa quali stagioni di una serie sono uscite.',
        keyboard: [button('Attiva TMDB', 'on'), button('Chiudi', 'close')],
      };
};

/** `/tmdb`, come `/utenti`: si apre in privato e per chi non è admin non esiste. */
export const handleTmdbMessage = async (
  message: Message,
  deps: PanelDependencies
): Promise<boolean> => {
  if (!/^\/(?:tmdb(?:@\w+)?|start tmdb)\s*$/i.test(message.text ?? '')) {
    return false;
  }
  if (!(await isAdministratorMessage(message, deps))) {
    return false;
  }
  if (message.chat.type === 'private') {
    const { text, keyboard } = await panel(deps);
    await deps.api.sendMessage(message.chat.id, text, {
      reply_markup: { inline_keyboard: keyboard },
    });
  } else {
    await deps.api.sendMessage(message.chat.id, 'La gestione di TMDB si apre in privato.', {
      reply_markup: {
        inline_keyboard: [[{ text: 'Gestisci TMDB', url: await botLink(deps, 'tmdb') }]],
      },
    });
  }
  return true;
};

/** Il pulsante dice lo stato voluto, non "inverti": premerlo due volte non cambia nulla. */
export const handleTmdbCallback = async (
  query: CallbackQuery,
  deps: PanelDependencies
): Promise<boolean> => {
  const action = query.data?.match(/^tm:(on|off|close)$/)?.[1];
  if (!action || !query.message) {
    return false;
  }
  if (!(await isBotAdministrator(query.from, deps))) {
    await rejectNonAdministrator(deps.api, query.id);
    return true;
  }
  await acknowledgeCallback(deps.api, query.id);
  const { chat, message_id: messageId } = query.message;
  if (action === 'close') {
    await deps.api.deleteMessage(chat.id, messageId);
    return true;
  }
  await deps.tmdb?.set(action === 'on');
  const { text, keyboard } = await panel(deps);
  try {
    await deps.api.editMessageText(chat.id, messageId, text, {
      reply_markup: { inline_keyboard: keyboard },
    });
  } catch (error) {
    if (!isMessageNotModified(error)) {
      throw error;
    }
  }
  return true;
};
