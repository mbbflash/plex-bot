import { ConditionalCheckFailedException } from '@aws-sdk/client-dynamodb';
import {
  DeleteCommand,
  GetCommand,
  PutCommand,
  QueryCommand,
  type DynamoDBDocumentClient,
} from '@aws-sdk/lib-dynamodb';
import { DynamoDocument } from '../../src/infrastructure/dynamo-document';
import type { StoredRow } from '../../src/infrastructure/stored-tables';

const itemKey = (key: { table: string; id: string }) => `${key.table}/${key.id}`;
const refused = () => new ConditionalCheckFailedException({ message: 'refused', $metadata: {} });

/** Emula solo le quattro operazioni usate dal bot; `pageSize` riproduce il limite di una query. */
export const dynamoMemory = (pageSize = 2) => {
  const items = new Map<string, StoredRow>();
  const faults = { loseResponse: false };

  const put = ({ input }: PutCommand) => {
    const row = structuredClone(input.Item) as StoredRow;
    const saved = items.get(itemKey(row));
    const previous = input.ExpressionAttributeValues?.[':previous'];
    if (previous ? saved?.revision !== previous : saved) {
      throw refused();
    }
    items.set(itemKey(row), row);
    if (faults.loseResponse) {
      // L'SDK ritenta la stessa scrittura, che ora trova la riga già cambiata.
      faults.loseResponse = false;
      throw refused();
    }
    return {};
  };
  const query = ({ input }: QueryCommand) => {
    const rows = [...items.values()]
      .filter((row) => row.table === input.ExpressionAttributeValues?.[':table'])
      .toSorted((left, right) => left.id.localeCompare(right.id));
    const start = input.ExclusiveStartKey
      ? rows.findIndex((row) => row.id === input.ExclusiveStartKey!.id) + 1
      : 0;
    const page = rows.slice(start, start + pageSize);
    const last = page.at(-1);
    return {
      Items: structuredClone(page),
      LastEvaluatedKey:
        last && start + pageSize < rows.length ? { table: last.table, id: last.id } : undefined,
    };
  };
  const send = jest.fn(async (command: unknown) => {
    if (command instanceof PutCommand) {
      return put(command);
    }
    if (command instanceof QueryCommand) {
      return query(command);
    }
    if (command instanceof GetCommand) {
      return { Item: items.get(itemKey(command.input.Key as StoredRow)) };
    }
    if (command instanceof DeleteCommand) {
      items.delete(itemKey(command.input.Key as StoredRow));
      return {};
    }
    throw new Error('Unexpected DynamoDB command');
  });
  const client = { send } as unknown as DynamoDBDocumentClient;
  return { database: new DynamoDocument('test', client), client, items, faults };
};
