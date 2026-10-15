import type { TelegramApi } from './types';

/** Telegram rifiuta una modifica identica al contenuto attuale: il messaggio è già quello giusto. */
export const isMessageNotModified = (error: unknown): boolean =>
  /message is not modified/i.test(
    error instanceof Error
      ? error.message
      : String((error as { description?: unknown } | null)?.description ?? error)
  );

/**
 * Rimuove i pulsanti lasciando il messaggio nello storico. È best effort: Telegram può aver già
 * modificato il messaggio, e l'interfaccia è comunque nello stato desiderato.
 */
export const clearInlineKeyboard = async (
  api: TelegramApi,
  chatId: number,
  messageId: number
): Promise<void> => {
  try {
    await api.editMessageReplyMarkup(chatId, messageId, { reply_markup: { inline_keyboard: [] } });
  } catch {
    // Nessuna azione necessaria.
  }
};
