import type { ResolvedDependencies } from '../types';
import type { CallbackQuery } from 'grammy/types';
import { tvButton, tvPresent } from '../tv-common';
import { handleTvManagement } from './tv-management-handler';
import { handleTvConfirmation } from './tv-confirmation-handler';
import { handleTvLegacy } from './tv-legacy-handler';
import { handleTvNavigation } from './tv-navigation-handler';
import { prepareGenericSeries } from '../tv-generic-series';
export { handleTvReply } from './tv-reply-handler';
export const handleTvCallback = async (
  query: CallbackQuery,
  deps: ResolvedDependencies
): Promise<boolean> => {
  if (!query.message) {
    return false;
  }
  const action = query.data ?? '';
  const managed = /^(?:tc|td|tl|tx|tu|tv):/.test(action);
  // Following can always be revoked, including during a feature rollback.
  if (await handleTvManagement(query, deps)) {
    return true;
  }
  if (!deps.tvFlowEnabled) {
    if (managed) {
      await tvPresent(deps, {
        chat: query.message.chat.id,
        text: 'Il nuovo flusso serie è temporaneamente sospeso. Le richieste già registrate restano conservate. Controlla /richieste.',
        keyboard: [[tvButton('Le mie richieste', 'requests:active:0')]],
        messageId: query.message.message_id,
      });
      return true;
    }
    return false;
  }
  return (
    (await handleTvConfirmation(query, deps)) ||
    (await handleTvLegacy(query, deps)) ||
    (await prepareGenericSeries(query, deps)) ||
    (await handleTvNavigation(query, deps))
  );
};
