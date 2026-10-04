import type { CallbackQuery } from 'grammy/types';
import { deliveryMetric } from '../delivery-metrics';
import type { HandlerDependencies } from '../types';

const authorized = async (query: CallbackQuery, dependencies: HandlerDependencies) => {
  const message = query.message;
  if (
    !message ||
    query.from.is_bot ||
    !(await dependencies.recoveryPanel?.isConfiguredChat(String(message.chat.id)))
  ) {
    return false;
  }
  if (message.chat.type === 'private') {
    return query.from.id === message.chat.id;
  }
  const member = await dependencies.api.getChatMember(message.chat.id, query.from.id);
  return member.status === 'creator' || member.status === 'administrator';
};

export const handleRecoveryPanelCallback = async (
  query: CallbackQuery,
  dependencies: HandlerDependencies
): Promise<boolean> => {
  if (!query.data?.startsWith('recovery-panel:')) {
    return false;
  }
  const action = query.data.slice('recovery-panel:'.length);
  const panel = dependencies.recoveryPanel;
  const recovery = dependencies.recovery;
  let valid = false;
  try {
    valid =
      !!panel &&
      !!recovery &&
      ['start', 'stop', 'refresh'].includes(action) &&
      (await authorized(query, dependencies)) &&
      (await panel.isCurrent(String(query.message!.chat.id), query.message!.message_id));
  } catch {
    deliveryMetric('RecoveryError');
  }
  if (!valid || !panel || !recovery) {
    await dependencies.api.answerCallbackQuery(query.id, {
      text: 'Scheda non disponibile o permessi amministratore insufficienti.',
      show_alert: true,
    });
    return true;
  }
  await dependencies.api.answerCallbackQuery(query.id);
  try {
    if (action === 'start') {
      await recovery.start();
    } else if (action === 'stop') {
      await recovery.stop();
    } else {
      await recovery.refresh();
    }
  } catch {
    deliveryMetric('RecoveryError');
    try {
      await panel.sync(
        undefined,
        '⚠️ Sincronizzazione incompleta. Premi Aggiorna stato o riprova.'
      );
    } catch {
      deliveryMetric('RecoveryError');
    }
  }
  return true;
};
