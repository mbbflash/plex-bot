import type { Message } from 'grammy/types';
import type { HandlerDependencies } from '../types';

const authorized = async (
  message: Message,
  dependencies: HandlerDependencies
): Promise<boolean> => {
  if (String(message.chat.id) !== dependencies.logChannel) {
    return false;
  }
  if (
    message.sender_chat?.id === message.chat.id &&
    ['channel', 'supergroup'].includes(message.chat.type)
  ) {
    return true;
  }
  if (message.from?.is_bot) {
    return false;
  }
  if (message.chat.type === 'private') {
    return message.from?.id === message.chat.id;
  }
  if (!message.from) {
    return false;
  }
  try {
    const member = await dependencies.api.getChatMember(message.chat.id, message.from.id);
    return member.status === 'creator' || member.status === 'administrator';
  } catch {
    return false;
  }
};

/** Commands are scoped to the existing admin chat; no public mode control is exposed. */
export const handleRecoveryCommand = async (
  message: Message,
  dependencies: HandlerDependencies
): Promise<boolean> => {
  const match = message.text?.match(/^\/verifica_(avvia|ferma|stato)(?:@(\w+))?\s*$/i);
  if (!match) {
    return false;
  }
  if (match[2]) {
    const me = await dependencies.api.getMe();
    if (me.username?.toLowerCase() !== match[2].toLowerCase()) {
      return true;
    }
  }
  if (!(await authorized(message, dependencies))) {
    return true;
  }
  const recovery = dependencies.recovery;
  let response = 'Il controllo della verifica non è disponibile in questo ambiente.';
  if (recovery) {
    try {
      if (match[1].toLowerCase() === 'avvia') {
        await recovery.start();
      } else if (match[1].toLowerCase() === 'ferma') {
        await recovery.stop();
      }
      response = await recovery.status();
    } catch {
      response =
        'Non ho completato la sincronizzazione della verifica. Riprova il comando; /verifica_stato mostra la modalità salvata.';
    }
  }
  await dependencies.api.sendMessage(message.chat.id, response);
  return true;
};
