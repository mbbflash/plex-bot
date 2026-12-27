import type { CallbackQuery } from 'grammy/types';
import { withDefaultDependencies } from '../dependencies';
import * as template from '../templates';
import type { HandlerDependencies } from '../types';
import { handleLogChannelCallback } from './log-channel-handler';
import { handleRecoveryPanelCallback } from './recovery-panel-handler';
import { handleTvAdminCallback } from './tv-admin-handler';
import { handleTvIssueAdmin } from '../tv-issues';
import { handleAskCallback, handleOldButton } from '../ask';
import { acknowledgeCallback, withCallbackFeedback } from '../callback-feedback';

/**
 * Router delle callback: risponde subito a Telegram, poi passa l'azione al primo flusso che la
 * riconosce. Le callback del canale di log sono soltanto azioni amministrative.
 */
export const createCallbackQueryHandler = (handlerDependencies: HandlerDependencies) => {
  const dependencies = withDefaultDependencies(handlerDependencies);
  const { api } = dependencies;

  const handle = async (query: CallbackQuery): Promise<void> => {
    const { message, data } = query;
    if (await handleRecoveryPanelCallback(query, dependencies)) {
      return;
    }
    if (message?.chat.id === Number(dependencies.logChannel) && data) {
      if (
        !(await handleTvAdminCallback(query, dependencies)) &&
        !(await handleTvIssueAdmin(query, dependencies))
      ) {
        await handleLogChannelCallback(query, dependencies);
      }
      return;
    }
    if (message?.chat.type !== 'private') {
      await acknowledgeCallback(api, query.id, template.privateOnly);
      return;
    }
    await acknowledgeCallback(api, query.id);
    if (!(await handleAskCallback(query, dependencies))) {
      await handleOldButton(query, dependencies);
    }
  };
  return withCallbackFeedback(api, handle);
};
