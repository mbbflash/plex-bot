import type { InlineKeyboardButton, InlineKeyboardMarkup } from 'grammy/types';
import { rich, type Piece } from './ask/rich';
import { isMessageNotModified } from './telegram-messages';
import type { TelegramApi } from './types';

const content = (pieces: Piece[], inline_keyboard: InlineKeyboardButton[][] = []) => {
  const { text, entities } = rich(pieces);
  const reply_markup: InlineKeyboardMarkup = { inline_keyboard };
  return [text, { entities, link_preview_options: { is_disabled: true }, reply_markup }] as const;
};

/** Un messaggio del canale di chi gestisce, che si aggiorna invece di moltiplicarsi. */
export class ChannelList {
  constructor(
    private readonly api: TelegramApi,
    private readonly channel: string
  ) {}

  async send(pieces: Piece[]): Promise<number> {
    return (await this.api.sendMessage(this.channel, ...content(pieces))).message_id;
  }

  async edit(message: number, pieces: Piece[], keyboard?: InlineKeyboardButton[][]) {
    try {
      await this.api.editMessageText(this.channel, message, ...content(pieces, keyboard));
    } catch (error) {
      if (!isMessageNotModified(error)) {
        throw error;
      }
    }
  }
}
