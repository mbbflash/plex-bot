import type { MessageEntity } from 'grammy/types';
import { MessageText } from '../../domain/message-text';

/** Un pezzo di testo; senza Markdown i titoli non vanno mai riscritti per proteggerne i simboli. */
export type Piece = string | { text: string; bold?: true; url?: string };

export const bold = (text: string): Piece => ({ text, bold: true });

export const rich = (pieces: Piece[]): { text: string; entities: MessageEntity[] } => {
  const message = new MessageText();
  for (const piece of pieces) {
    const { text, bold: isBold, url } = typeof piece === 'string' ? { text: piece } : piece;
    message.add(
      text,
      ...(isBold ? [{ type: 'bold' as const }] : []),
      ...(url ? [{ type: 'text_link' as const, url }] : [])
    );
  }
  return { text: message.text, entities: message.entities };
};
