import type { Message, MessageEntity } from 'grammy/types';
import { isAdminChatMessage, isForAnotherBot } from '../admin-access';
import { boldHeadline } from '../telegram-messages';
import type { HandlerDependencies } from '../types';

/** Commands are scoped to the existing admin chat; no public mode control is exposed. */
export const handleRecoveryCommand = async (
  message: Message,
  dependencies: HandlerDependencies
): Promise<boolean> => {
  const match = message.text?.match(/^\/verifica_(avvia|ferma|stato)(?:@(\w+))?\s*$/i);
  if (!match) {
    return false;
  }
  if (!(await isAdminChatMessage(message, dependencies))) {
    return true;
  }
  if (await isForAnotherBot(dependencies.api, match[2])) {
    return true;
  }
  const recovery = dependencies.recovery;
  let response = 'Il controllo della verifica non è disponibile in questo ambiente.';
  let entities: MessageEntity[] | undefined;
  if (recovery) {
    try {
      if (match[1].toLowerCase() === 'avvia') {
        await recovery.start();
      } else if (match[1].toLowerCase() === 'ferma') {
        await recovery.stop();
      }
      response = await recovery.status();
      entities = boldHeadline(response);
    } catch {
      response =
        'Non ho completato la sincronizzazione della verifica. Riprova il comando; /verifica_stato mostra la modalità salvata.';
    }
  }
  await dependencies.api.sendMessage(message.chat.id, response, { entities });
  return true;
};
