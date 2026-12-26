import type { CallbackQuery } from 'grammy/types';
import type { TelegramApi } from './types';

// Log only the operation and numeric error code: Telegram errors may contain credentials.
export const logCallbackFailure = (stage: string, error: unknown) => {
  const code = (error as { error_code?: unknown } | null)?.error_code;
  console.error(
    JSON.stringify({ callbackFailure: stage, code: typeof code === 'number' ? code : undefined })
  );
};

export const acknowledgeCallback = async (api: TelegramApi, id: string, text?: string) => {
  try {
    await (text ? api.answerCallbackQuery(id, { text }) : api.answerCallbackQuery(id));
  } catch (error) {
    // A delayed callback can expire while the bot is stopped. Acknowledgement is UI feedback,
    // not authorization: the action must still pass its usual ownership checks.
    logCallbackFailure('acknowledge', error);
  }
};

export const rejectNonAdministrator = async (api: TelegramApi, id: string) => {
  try {
    await api.answerCallbackQuery(id, {
      text: 'Solo gli amministratori del canale possono usare questo pulsante.',
      show_alert: true,
    });
  } catch (error) {
    logCallbackFailure('reject', error);
  }
};

export const withCallbackFeedback =
  (api: TelegramApi, handle: (query: CallbackQuery) => Promise<void>) =>
  async (query: CallbackQuery): Promise<void> => {
    try {
      await handle(query);
    } catch (error) {
      logCallbackFailure('action', error);
      try {
        await api.answerCallbackQuery(query.id, {
          text: 'Non sono riuscito a completare questa azione. Controlla /richieste prima di riprovare.',
          show_alert: true,
        });
      } catch (feedbackError) {
        logCallbackFailure('feedback', feedbackError);
      }
      throw error;
    }
  };
