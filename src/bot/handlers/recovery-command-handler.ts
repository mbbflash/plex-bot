import type { Message } from 'grammy/types';
import { isAdminChatMessage } from '../admin-access';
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
  if (match[2]) {
    const me = await dependencies.api.getMe();
    if (me.username?.toLowerCase() !== match[2].toLowerCase()) {
      return true;
    }
  }
  if (!(await isAdminChatMessage(message, dependencies))) {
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
