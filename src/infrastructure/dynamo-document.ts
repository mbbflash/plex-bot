import { randomUUID } from 'node:crypto';
import { ConditionalCheckFailedException, DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  DeleteCommand,
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
} from '@aws-sdk/lib-dynamodb';
import type { SideTable, Table, TableDocument, TableName, TableRow } from './table-document';

type Data = Record<string, string>;
export interface StoredRow {
  /** Chiave di partizione: tutte le righe di una tabella si leggono con una sola query. */
  table: string;
  id: string;
  /** Ordine di inserimento, lo stesso delle righe nella copia su Sheets. */
  position: number;
  /** Cambia a ogni scrittura: impedisce a due esecuzioni di sovrascriversi. */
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

/** Come una riga di Sheets: solo testo, celle mancanti vuote, `undefined` lascia la cella com'è. */
const merge = (data: Data, values: object): Data => ({
  ...data,
  ...Object.fromEntries(
    Object.entries(values)
      .filter(([, value]) => value !== undefined && value !== null)
      .map(([key, value]) => [key, String(value)])
  ),
});

export class DynamoDocument implements TableDocument {
  readonly sheetsById: Record<number, Table>;
  readonly sheetsByTitle: Record<SideTable, Table>;
  private readonly changed = new Set<TableName>();
  private lastPosition = 0;

  constructor(
    private readonly tableName: string,
    private readonly client = DynamoDBDocumentClient.from(new DynamoDBClient({ maxAttempts: 8 }))
  ) {
    const { requests, ...side } = Object.fromEntries(
      tableNames.map((name) => [name, this.table(name)])
    ) as Record<TableName, Table>;
    this.sheetsById = { 0: requests };
    this.sheetsByTitle = side;
  }

  async loadInfo(): Promise<void> {}

  async addSheet({ title }: { title: string }): Promise<never> {
    throw new Error(`Unknown storage table ${title}`);
  }

  /** Tabelle scritte dall'ultima chiamata; servono alla copia su Sheets. */
  takeChanged(): TableName[] {
    const names = [...this.changed];
    this.changed.clear();
    return names;
  }

  async read(name: TableName): Promise<StoredRow[]> {
    const rows: StoredRow[] = [];
    let start: Record<string, unknown> | undefined;
    do {
      const page = await this.client.send(
        new QueryCommand({
          TableName: this.tableName,
          KeyConditionExpression: '#table = :table',
          ExpressionAttributeNames: { '#table': 'table' },
          ExpressionAttributeValues: { ':table': name },
          ConsistentRead: true,
          ExclusiveStartKey: start,
        })
      );
      rows.push(...((page.Items ?? []) as StoredRow[]));
      start = page.LastEvaluatedKey;
    } while (start);
    return rows.toSorted((left, right) => left.position - right.position);
  }

  /** Inserisce una riga nuova; una chiave già presente è un errore, mai una sovrascrittura. */
  async insert(name: TableName, values: object, position = this.nextPosition()): Promise<void> {
    const data = merge({}, values);
    const id = data[tableSchemas[name].key];
    if (!id) {
      throw new Error(`Missing ${name} row identity`);
    }
    await this.put({ table: name, id, position, revision: randomUUID(), data });
  }

  /** Solo per la migrazione: il ruolo della Lambda non ha il permesso di cancellare. */
  async clear(name: TableName): Promise<void> {
    for (const { table, id } of await this.read(name)) {
      await this.client.send(new DeleteCommand({ TableName: this.tableName, Key: { table, id } }));
    }
  }

  private nextPosition(): number {
    this.lastPosition = Math.max(this.lastPosition + 1, Date.now() * 1000);
    return this.lastPosition;
  }

  private async put(row: StoredRow, previous?: string): Promise<void> {
    // Anche una scrittura dall'esito incerto può essere arrivata: la copia va ricontrollata.
    this.changed.add(row.table as TableName);
    try {
      await this.client.send(
        new PutCommand({
          TableName: this.tableName,
          Item: row,
          ...(previous
            ? {
                ConditionExpression: 'revision = :previous',
                ExpressionAttributeValues: { ':previous': previous },
              }
            : { ConditionExpression: 'attribute_not_exists(id)' }),
        })
      );
    } catch (error) {
      // L'SDK ritenta da solo: se la prima risposta si è persa, la riga salvata è già la nostra.
      if (!(error instanceof ConditionalCheckFailedException)) {
        throw error;
      }
      const saved = await this.client.send(
        new GetCommand({
          TableName: this.tableName,
          Key: { table: row.table, id: row.id },
          ConsistentRead: true,
        })
      );
      if (saved.Item?.revision !== row.revision) {
        throw error;
      }
    }
  }

  private row(name: TableName, stored: StoredRow): TableRow {
    const { key, headers } = tableSchemas[name];
    const blank = Object.fromEntries(headers.map((header) => [header, '']));
    let current = stored;
    let data = merge(blank, stored.data);
    return {
      get: (field) => data[field],
      set: (field, value) => {
        data = merge(data, { [field]: value });
      },
      assign: (values) => {
        data = merge(data, values);
      },
      toObject: () => ({ ...data }),
      save: async () => {
        if (data[key] !== current.id) {
          throw new Error(`The ${name} row identity is immutable`);
        }
        const next = { ...current, revision: randomUUID(), data };
        await this.put(next, current.revision);
        current = next;
      },
    };
  }

  private table(name: TableName): Table {
    return {
      headerValues: tableSchemas[name].headers,
      loadHeaderRow: async () => {},
      getRows: async () => (await this.read(name)).map((stored) => this.row(name, stored)),
      addRow: (values) => this.insert(name, values),
      addRows: async (items) => {
        for (const values of items) {
          await this.insert(name, values);
        }
      },
    };
  }
}

/** Senza la variabile il bot continua a usare Google Sheets, in locale come in produzione. */
export const dynamoDocument = (
  tableName = process.env.DYNAMODB_TABLE
): DynamoDocument | undefined =>
  tableName?.trim() ? new DynamoDocument(tableName.trim()) : undefined;
