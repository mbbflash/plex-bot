import { randomUUID } from 'node:crypto';
import { ConditionalCheckFailedException, DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  DeleteCommand,
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
} from '@aws-sdk/lib-dynamodb';
import {
  mergeCells,
  storedRow,
  tableNames,
  tableSchemas,
  type StoredDocument,
  type StoredRow,
} from './stored-tables';
import type { SideTable, Table, TableName } from './table-document';

export class DynamoDocument implements StoredDocument {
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
    const data = mergeCells({}, values);
    const id = data[tableSchemas[name].key];
    if (!id) {
      throw new Error(`Missing ${name} row identity`);
    }
    await this.put({ table: name, id, position, revision: randomUUID(), data });
  }

  /** Solo per la migrazione: la Lambda può cancellare soltanto le scelte temporanee. */
  async clear(name: TableName): Promise<void> {
    for (const row of await this.read(name)) {
      await this.remove(row);
    }
  }

  private async remove({ table, id }: StoredRow): Promise<void> {
    this.changed.add(table as TableName);
    await this.client.send(new DeleteCommand({ TableName: this.tableName, Key: { table, id } }));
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

  private table(name: TableName): Table {
    return {
      headerValues: tableSchemas[name].headers,
      loadHeaderRow: async () => {},
      getRows: async () =>
        (await this.read(name)).map((stored) =>
          storedRow(name, stored, {
            save: async (current, data) => {
              const next = { ...current, revision: randomUUID(), data };
              await this.put(next, current.revision);
              return next;
            },
            remove: (current) => this.remove(current),
          })
        ),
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
