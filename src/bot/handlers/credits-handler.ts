import type { CallbackQuery } from 'grammy/types';
import { isBotAdministrator } from '../admin-access';
import { acknowledgeCallback, rejectNonAdministrator } from '../callback-feedback';
import { editCredits, sendTmdbLogo, type CreditsDependencies } from '../credits';
import { isMessageNotModified } from '../telegram-messages';

/** Il pulsante dice lo stato voluto, non "inverti": premerlo due volte non cambia nulla. */
export const handleCreditsCallback = async (
  query: CallbackQuery,
  deps: CreditsDependencies
): Promise<boolean> => {
  const action = query.data?.match(/^tm:(on|off)$/)?.[1];
  if (!action || !query.message) {
    return false;
  }
  if (!(await isBotAdministrator(query.from, deps))) {
    await rejectNonAdministrator(deps.api, query.id);
    return true;
  }
  await acknowledgeCallback(deps.api, query.id);
  const { chat, message_id: messageId } = query.message;
  const enable = action === 'on';
  const changed = !!deps.tmdb && (await deps.tmdb.enabled()) !== enable;
  if (changed) {
    await deps.tmdb?.set(enable);
  }
  let logoShown = false;
  try {
    ({ logoShown } = await editCredits(deps, chat.id, messageId, 'photo' in query.message));
  } catch (error) {
    if (!isMessageNotModified(error)) {
      throw error;
    }
  }
  if (changed && enable && !logoShown) {
    await sendTmdbLogo(deps, chat.id);
  }
  return true;
};
