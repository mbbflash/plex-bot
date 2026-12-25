import type { TvTable } from '../domain/tv-state';

type Data = Record<string, string>;
export type TableName =
  | 'requests'
  | TvTable
  | 'season_contexts'
  | 'notification_archive'
  | 'bot_control'
  | 'bot_panels'
  | 'bot_users';

/** Riga di una tabella: le modifiche restano in memoria finché non viene chiamato `save`. */
export interface TableRow {
  get(key: string): any;
  set(key: string, value: any): void;
  assign(values: object): void;
  toObject(): Record<string, any>;
  save(): Promise<void>;
  delete(): Promise<void>;
}

export interface Table {
  getRows(): Promise<TableRow[]>;
  addRow(values: object): Promise<void>;
  addRows(values: object[]): Promise<void>;
}

export interface StoredRow {
  id: string;
  /** Ordine di inserimento, lo stesso delle righe nella copia su Sheets. */
  position: number;
  /** Cambia a ogni scrittura: chi ha letto una versione precedente non può sovrascriverla. */
  revision: string;
  data: Data;
}

const eventTable = { key: 'id', headers: ['id', 'payload'] };
export const tableSchemas: Record<TableName, { key: string; headers: string[] }> = {
  requests: {
    key: 'request_id',
    headers: [
      'id',
      'season',
      'madeby',
      'users',
      'timestamp',
      'chat_id',
      'msg_id',
      'status',
      'title',
      'year',
      'content_type',
      'metadata_updated_at',
      'request_id',
      'action_ids',
      'delivery_status',
      'delivery_attempts',
      'delivery_next_retry_at',
      'log_kind',
      'log_coverage',
      'log_observed_at',
      'season_intents',
      'episode_goals',
      'episode_events',
      'legacy_verification',
    ],
  },
  season_contexts: { key: 'token', headers: ['token', 'chat_id', 'expires_at', 'payload'] },
  series_request_batches: eventTable,
  series_follows: eventTable,
  content_issues: eventTable,
  notification_archive: { key: 'id', headers: ['id', 'owner', 'payload'] },
  bot_control: { key: 'key', headers: ['key', 'mode', 'started_at', 'last_tick_at'] },
  bot_panels: { key: 'key', headers: ['key', 'chat_id', 'message_id'] },
  bot_users: {
    key: 'user_id',
    headers: [
      'user_id',
      'username',
      'name',
      'status',
      'requested_at',
      'decided_at',
      'decided_by',
      'card_message_id',
    ],
  },
};
export const tableNames = Object.keys(tableSchemas) as TableName[];

/** Solo testo, come nella copia su Sheets; `undefined` lascia la cella com'è. */
export const mergeCells = (data: Data, values: object): Data => ({
  ...data,
  ...Object.fromEntries(
    Object.entries(values)
      .filter(([, value]) => value !== undefined && value !== null)
      .map(([key, value]) => [key, String(value)])
  ),
});

const blanks = Object.fromEntries(
  tableNames.map((name) => [
    name,
    Object.fromEntries(tableSchemas[name].headers.map((header) => [header, ''])),
  ])
) as Record<TableName, Data>;

interface RowWriter {
  /** Riceve la versione letta e restituisce quella scritta. */
  save(current: StoredRow, data: Data): Promise<StoredRow>;
  remove(current: StoredRow): Promise<void>;
}

/** Riga modificabile in memoria finché non viene salvata. */
export const storedRow = (name: TableName, stored: StoredRow, writer: RowWriter): TableRow => {
  let current = stored;
  let data = stored.data;
  return {
    // Una lettura completa crea un oggetto per riga: le celle si copiano solo quando servono.
    get: (field) => data[field] ?? blanks[name][field],
    set: (field, value) => {
      data = mergeCells(data, { [field]: value });
    },
    assign: (values) => {
      data = mergeCells(data, values);
    },
    toObject: () => ({ ...blanks[name], ...data }),
    save: async () => {
      if (data[tableSchemas[name].key] !== current.id) {
        throw new Error(`The ${name} row identity is immutable`);
      }
      current = await writer.save(current, data);
    },
    delete: () => writer.remove(current),
  };
};
