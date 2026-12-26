import type { Message } from 'grammy/types';
import { usageSummary } from '../../domain/free-limits';
import { isAdminChatMessage, isForAnotherBot } from '../admin-access';
import { logCallbackFailure } from '../callback-feedback';
import type { HandlerDependencies } from '../types';

const summary = async ({ usage }: HandlerDependencies): Promise<string> => {
  if (!usage) {
    return 'Il controllo dei limiti gratuiti non è attivo; serve il token di sola lettura descritto nella guida del bot.';
  }
  try {
    return usageSummary(await usage(), Date.now());
  } catch (error) {
    logCallbackFailure('usage-summary', error);
    return 'Adesso Cloudflare non mi dà i consumi. Riprova tra qualche minuto; se continua, il token può essere scaduto.';
  }
};

/** Quanto resta del piano gratuito: solo nel canale di chi gestisce il bot. */
export const handleLimitsCommand = async (
  message: Message,
  dependencies: HandlerDependencies
): Promise<boolean> => {
  const match = message.text?.match(/^\/limiti(?:@(\w+))?\s*$/i);
  if (!match) {
    return false;
  }
  if (
    !(await isForAnotherBot(dependencies.api, match[1])) &&
    (await isAdminChatMessage(message, dependencies))
  ) {
    await dependencies.api.sendMessage(message.chat.id, await summary(dependencies));
  }
  return true;
};
