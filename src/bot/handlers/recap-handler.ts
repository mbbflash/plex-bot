import type { CallbackQuery, Message } from 'grammy/types';
import { isAdminChatMessage, isBotAdministrator } from '../admin-access';
import { acknowledgeCallback, rejectNonAdministrator } from '../callback-feedback';
import { draftButtons, type Recap } from '../recap/recap';
import { isMessageNotModified } from '../telegram-messages';
import type { TelegramApi } from '../types';

interface RecapDependencies {
  api: TelegramApi;
  logChannel: string;
  /** Assente quando il canale del recap non è configurato. */
  recap?: Recap;
}

/** `/recap` vale solo nel canale di chi gestisce il bot; altrove non risponde nemmeno. */
export const handleRecapCommand = async (
  message: Message,
  deps: RecapDependencies
): Promise<boolean> => {
  if (!/^\/recap(?:@\w+)?\s*$/i.test(message.text ?? '')) {
    return false;
  }
  if (!(await isAdminChatMessage(message, deps))) {
    return true;
  }
  if (deps.recap) {
    await deps.recap.ask();
    await deps.api.sendMessage(
      message.chat.id,
      'Guardo che cosa c’è di nuovo su Plex. Tra poco trovi qui l’anteprima, nel canale non esce nulla finché non la approvi.'
    );
  } else {
    await deps.api.sendMessage(message.chat.id, 'Il recap non è configurato.');
  }
  return true;
};

const stale = (api: TelegramApi, id: string) =>
  api.answerCallbackQuery(id, {
    text: 'Questa anteprima non vale più. Scrivi /recap per averne una nuova.',
    show_alert: true,
  });

export const handleRecapCallback = async (
  query: CallbackQuery,
  deps: RecapDependencies
): Promise<boolean> => {
  const [, action, id] = query.data?.match(/^rc:(go|no|skip|drop|back):(\w{1,16})$/) ?? [];
  if (!action || !query.message) {
    return false;
  }
  const { api, recap, logChannel } = deps;
  const { chat, message_id: messageId } = query.message;
  if (String(chat.id) !== logChannel || !(await isBotAdministrator(query.from, deps))) {
    await rejectNonAdministrator(api, query.id);
    return true;
  }
  const draft = recap?.store.draft;
  // Un doppio tocco, o i pulsanti di un'anteprima vecchia, non possono pubblicare niente.
  if (!recap || draft?.id !== id || (action === 'go' && !draft.messages.length)) {
    await stale(api, query.id);
    return true;
  }
  await acknowledgeCallback(api, query.id);
  const show = async (text: string, buttons?: ReturnType<typeof draftButtons>) => {
    try {
      await api.editMessageText(chat.id, messageId, text, { reply_markup: buttons });
    } catch (error) {
      if (!isMessageNotModified(error)) {
        throw error;
      }
    }
  };
  if (action === 'go') {
    const { text, done } = await recap.publish(draft);
    await show(text, done ? undefined : draftButtons(id));
    recap.unlock();
  } else if (action === 'no') {
    recap.store.draft = undefined;
    await show('Va bene, non pubblico nulla. Questi titoli restano per il prossimo recap.');
  } else if (action === 'skip') {
    await show(
      `Sicuro? ${draft.total === 1 ? 'Questo titolo non comparirà' : `Queste ${draft.total} aggiunte non compariranno`} in nessun recap, nemmeno nei prossimi.`,
      {
        inline_keyboard: [
          [{ text: 'Sì, non annunciarli', callback_data: `rc:drop:${id}` }],
          [{ text: 'Torna indietro', callback_data: `rc:back:${id}` }],
        ],
      }
    );
  } else if (action === 'drop') {
    await recap.close(draft);
    await show('Fatto, non li annuncerò. Il prossimo recap parte da adesso.');
  } else {
    const buttons = draftButtons(id).inline_keyboard;
    await show('👆 L’anteprima è qui sopra. Nel canale non è ancora uscito questo recap.', {
      inline_keyboard: draft.messages.length ? buttons : buttons.slice(1),
    });
  }
  return true;
};
