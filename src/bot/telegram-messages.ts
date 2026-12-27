import type { MessageEntity } from 'grammy/types';
import { formatItalianImdbUrl } from '../domain/imdb-identity';
import type { TelegramApi } from './types';

/** L'anteprima punta solo alla pagina italiana di IMDb, mai agli altri link del messaggio. */
export const smallPreview = (imdb: string | undefined) =>
  imdb ? { url: formatItalianImdbUrl(imdb), prefer_small_media: true } : { is_disabled: true };

/** La prima riga in grassetto, per i messaggi del canale scritti come testo semplice. */
export const boldHeadline = (text: string): MessageEntity[] => [
  { type: 'bold', offset: 0, length: text.split('\n', 1)[0].length },
];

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
