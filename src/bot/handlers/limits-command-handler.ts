import type { Message, MessageEntity } from 'grammy/types';
import { usageSummary } from '../../domain/free-limits';
import { isAdminChatMessage, isForAnotherBot } from '../admin-access';
import { logCallbackFailure } from '../callback-feedback';
import { boldHeadline } from '../telegram-messages';
import type { HandlerDependencies } from '../types';

const summary = async ({
  usage,
}: HandlerDependencies): Promise<{ text: string; entities?: MessageEntity[] }> => {
  if (!usage) {
    return {
      text: 'Il controllo dei limiti gratuiti non è attivo; serve il token di sola lettura descritto nella guida del bot.',
    };
  }
  try {
    const text = usageSummary(await usage(), Date.now());
    return { text, entities: boldHeadline(text) };
  } catch (error) {
    logCallbackFailure('usage-summary', error);
    return {
      text: 'Adesso Cloudflare non mi dà i consumi. Riprova tra qualche minuto; se continua, il token può essere scaduto.',
    };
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
    (await isAdminChatMessage(message, dependencies)) &&
    !(await isForAnotherBot(dependencies.api, match[1]))
  ) {
    const { text, entities } = await summary(dependencies);
    await dependencies.api.sendMessage(message.chat.id, text, { entities });
  }
  return true;
};
