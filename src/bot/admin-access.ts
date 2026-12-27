import type { CallbackQuery, Message, User } from 'grammy/types';
import type { HandlerDependencies, TelegramApi } from './types';

/** Indefinito quando Telegram non risponde: non sapere non vuol dire che il ruolo è stato tolto. */
const administratorRole = async (
  api: Pick<TelegramApi, 'getChatMember'>,
  chatId: number | string,
  user: User
): Promise<boolean | undefined> => {
  try {
    const member = await api.getChatMember(chatId, user.id);
    return member.status === 'creator' || member.status === 'administrator';
  } catch (error) {
    return (error as { error_code?: unknown } | null)?.error_code === 400 ? false : undefined;
  }
};

/** Chi amministra la chat; un errore di Telegram equivale sempre a un accesso negato. */
const isChatAdministrator = async (
  api: Pick<TelegramApi, 'getChatMember'>,
  chatId: number | string,
  user: User
): Promise<boolean> => (await administratorRole(api, chatId, user)) === true;

/** Un pulsante amministrativo vale solo per chi amministra la chat in cui si trova. */
export const isCallbackAdministrator = async (
  api: Pick<TelegramApi, 'getChatMember'>,
  query: CallbackQuery
): Promise<boolean> => {
  const chat = query.message?.chat;
  if (!chat || query.from.is_bot) {
    return false;
  }
  return chat.type === 'private'
    ? chat.id === query.from.id
    : isChatAdministrator(api, chat.id, query.from);
};

/** Un comando può nominare il bot a cui è rivolto, quando nella chat ce n'è più di uno. */
export const isForAnotherBot = async (
  api: Pick<TelegramApi, 'getMe'>,
  name: string | undefined
): Promise<boolean> =>
  Boolean(name) && (await api.getMe()).username?.toLowerCase() !== name!.toLowerCase();

/** Messaggi scritti nella chat admin: post del canale, admin anonimi o amministratori. */
export const isAdminChatMessage = async (
  message: Message,
  { api, logChannel }: Pick<HandlerDependencies, 'api' | 'logChannel'>
): Promise<boolean> => {
  if (String(message.chat.id) !== logChannel) {
    return false;
  }
  if (
    message.sender_chat?.id === message.chat.id &&
    ['channel', 'supergroup'].includes(message.chat.type)
  ) {
    return true;
  }
  if (!message.from || message.from.is_bot) {
    return false;
  }
  return message.chat.type === 'private'
    ? message.from.id === message.chat.id
    : isChatAdministrator(api, message.chat.id, message.from);
};

/** Come sopra, ma accetta anche un amministratore del canale che scrive al bot in privato. */
export const isAdministratorMessage = async (
  message: Message,
  dependencies: Pick<HandlerDependencies, 'api' | 'logChannel'>
): Promise<boolean> => {
  if (String(message.chat.id) === dependencies.logChannel) {
    return isAdminChatMessage(message, dependencies);
  }
  return (
    message.chat.type === 'private' &&
    !!message.from &&
    !message.from.is_bot &&
    isChatAdministrator(dependencies.api, dependencies.logChannel, message.from)
  );
};

/** Amministratore del canale di log, ovunque stia scrivendo o premendo un pulsante. */
export const isBotAdministrator = async (
  user: User,
  { api, logChannel }: Pick<HandlerDependencies, 'api' | 'logChannel'>
): Promise<boolean> =>
  !user.is_bot &&
  (String(user.id) === logChannel || (await isChatAdministrator(api, logChannel, user)));

/** Vero solo quando Telegram conferma che la persona non amministra più il canale. */
export const lostAdministratorRole = async (
  user: User,
  { api, logChannel }: Pick<HandlerDependencies, 'api' | 'logChannel'>
): Promise<boolean> =>
  String(user.id) !== logChannel && (await administratorRole(api, logChannel, user)) === false;
