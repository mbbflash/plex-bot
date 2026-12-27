import type { Message } from 'grammy/types';
import { parseSeason } from '../../domain/request';
import { formatLegacyRequestId } from '../../domain/imdb-identity';
import { isAdministratorMessage } from '../admin-access';
import { deliverRequestLog } from '../request-log-delivery';
import type { HandlerDependencies } from '../types';

const resendToLogChannel = async (
  text: string,
  dependencies: HandlerDependencies
): Promise<void> => {
  const match = text.match(/^\/resend(?:@\w+)?\s+(tt\d{1,10})(?:\s+(.+?))?\s*$/i);
  if (!match) {
    return;
  }
  const imdbId = match[1];
  const season = match[2] === undefined ? undefined : parseSeason(match[2]);
  if (match[2] !== undefined && season === undefined) {
    return;
  }
  const id = formatLegacyRequestId(imdbId);
  const found = await dependencies.store.getRow({ id, season });
  if (found) {
    await deliverRequestLog(found, dependencies, { replace: true, explicit: true });
  }
};

/** Comando amministrativo: nel canale di log, oppure in privato da un suo amministratore. */
export const handleResendCommand = async (
  message: Message,
  dependencies: HandlerDependencies
): Promise<boolean> => {
  const text = message.text ?? '';
  if (!/^\/resend(?:@\w+)?(?:\s|$)/i.test(text)) {
    return false;
  }
  if (await isAdministratorMessage(message, dependencies)) {
    await resendToLogChannel(text, dependencies);
  } else if (message.chat.type === 'private') {
    await dependencies.api.sendMessage(
      message.chat.id,
      'Questo comando è riservato agli amministratori.'
    );
  }
  return true;
};
