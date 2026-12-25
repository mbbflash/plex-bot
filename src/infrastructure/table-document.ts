import type { TvTable } from '../domain/tv-state';

/** Ogni valore si salva come testo, esattamente com'è. */
export const asText = { raw: true };

/** Riga di una tabella: le modifiche restano in memoria finché non viene chiamato `save`. */
export interface TableRow {
  get(key: string): any;
  set(key: string, value: any): void;
  assign(values: object): void;
  toObject(): Record<string, any>;
  save(options?: { raw?: boolean }): Promise<void>;
  delete(): Promise<void>;
}

export interface Table {
  readonly headerValues: string[];
  loadHeaderRow(): Promise<void>;
  getRows(): Promise<TableRow[]>;
  addRow(values: any, options?: { raw?: boolean }): Promise<unknown>;
  addRows(values: any[], options?: { raw?: boolean }): Promise<unknown>;
}

/**
 * Parte di un documento usata dagli store. Google Sheets la soddisfa così com'è; DynamoDB la
 * implementa in `dynamo-document.ts`, quindi le regole delle richieste restano in un solo punto.
 */
export interface TableDocument {
  loadInfo(): Promise<void>;
  /** Le richieste sono sempre nella tabella 0. */
  readonly sheetsById: Record<number, Table>;
  readonly sheetsByTitle: Record<string, Table>;
  addSheet(properties: { title: string; headerValues: string[] }): Promise<unknown>;
}

export type SideTable =
  TvTable | 'season_contexts' | 'notification_archive' | 'bot_control' | 'bot_panels' | 'bot_users';
export type TableName = 'requests' | SideTable;
