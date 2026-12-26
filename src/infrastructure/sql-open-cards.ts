import type { OpenCard, OpenCards } from '../domain/open-card';
import type { SqlDatabase } from './bot-database';

/**
 * Una riga per chat, in una tabella a parte: vale solo per la conversazione in corso, quindi non
 * finisce nella copia su Sheets né nel backup e non costa chiamate esterne.
 */
export class SqlOpenCards implements OpenCards {
  constructor(private readonly sql: SqlDatabase) {
    sql.exec('CREATE TABLE IF NOT EXISTS open_cards (chat INTEGER PRIMARY KEY, card TEXT)');
  }

  get(chat: number): OpenCard | undefined {
    const [row] = this.sql.exec('SELECT card FROM open_cards WHERE chat = ?', chat).toArray();
    return row && (JSON.parse(String(row.card)) as OpenCard);
  }

  set(chat: number, card: OpenCard): void {
    this.sql.exec(
      'INSERT INTO open_cards (chat, card) VALUES (?, ?) ON CONFLICT (chat) DO UPDATE SET card = excluded.card',
      chat,
      JSON.stringify(card)
    );
  }
}
