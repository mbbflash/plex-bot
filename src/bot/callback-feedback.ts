import type { CallbackQuery } from 'grammy/types';
import type { TelegramApi } from './types';

// Log only the operation and numeric error code: Telegram errors may contain credentials.
export const logCallbackFailure = (stage: string, error: unknown) => {
  const code = (error as { error_code?: unknown } | null)?.error_code;
  console.error(
    JSON.stringify({ callbackFailure: stage, code: typeof code === 'number' ? code : undefined })
  );
};

export const acknowledgeCallback = async (api: TelegramApi, id: string) => {
  try {
    await api.answerCallbackQuery(id);
  } catch (error) {
    // A delayed callback can expire while Lambda is paused. Acknowledgement is UI feedback,
    // not authorization: the action must still pass its usual ownership checks.
    logCallbackFailure('acknowledge', error);
  }
};

export const withCallbackFeedback =
  (api: TelegramApi, handle: (query: CallbackQuery) => Promise<void>) =>
  async (query: CallbackQuery): Promise<void> => {
    try {
      await handle(query);
    } catch (error) {
      logCallbackFailure('action', error);
      if (query.message) {
        try {
          await api.sendMessage(
            query.message.chat.id,
            'Non sono riuscito a completare questa azione. Controlla /richieste prima di riprovare; per riaprire il menu usa /start.'
          );
        } catch (feedbackError) {
          logCallbackFailure('feedback', feedbackError);
        }
      }
      throw error;
    }
  };
