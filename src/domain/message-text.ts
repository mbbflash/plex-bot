import type { MessageEntity } from 'grammy/types';

type Mark =
  { type: 'bold' } | { type: 'expandable_blockquote' } | { type: 'text_link'; url: string };

/**
 * Testo con le entità di Telegram: titoli e nomi scritti da altri non diventano mai formattazione.
 * Telegram conta le posizioni in unità UTF-16, come la lunghezza delle stringhe.
 */
export class MessageText {
  text = '';
  readonly entities: MessageEntity[] = [];

  add(text: string, ...marks: Mark[]): this {
    const range = { offset: this.text.length, length: text.length };
    this.entities.push(...marks.map((mark) => ({ ...mark, ...range })));
    this.text += text;
    return this;
  }

  bold(text: string): this {
    return this.add(text, { type: 'bold' });
  }

  link(text: string, url?: string): this {
    return url ? this.add(text, { type: 'text_link', url }) : this.add(text);
  }
}
