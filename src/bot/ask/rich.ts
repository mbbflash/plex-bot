import type { MessageEntity } from 'grammy/types';

/** Un pezzo di testo; senza Markdown i titoli non vanno mai riscritti per proteggerne i simboli. */
export type Piece = string | { text: string; bold?: true; url?: string };

export const bold = (text: string): Piece => ({ text, bold: true });

/** Telegram conta le posizioni in unità UTF-16, come la lunghezza delle stringhe. */
export const rich = (pieces: Piece[]): { text: string; entities: MessageEntity[] } => {
  let text = '';
  const entities: MessageEntity[] = [];
  for (const piece of pieces) {
    const item = typeof piece === 'string' ? { text: piece } : piece;
    const range = { offset: text.length, length: item.text.length };
    if (item.bold) {
      entities.push({ type: 'bold', ...range });
    }
    if (item.url) {
      entities.push({ type: 'text_link', ...range, url: item.url });
    }
    text += item.text;
  }
  return { text, entities };
};
