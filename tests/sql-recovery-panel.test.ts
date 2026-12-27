import { parseRecoveryPanelReference } from '../src/domain/recovery-panel';
import {
  prepareRecoveryPanel,
  SqlRecoveryPanelStore,
} from '../src/infrastructure/sql-recovery-panel';
import { memoryDatabase } from './support/memory-database';

const reference = { chatId: '-100', messageId: 12 };

it('prepares panel storage idempotently and preserves its saved reference', async () => {
  const { database, rows } = memoryDatabase();
  const store = new SqlRecoveryPanelStore(database);
  await expect(store.write(reference)).rejects.toThrow('Missing');
  await prepareRecoveryPanel(database);
  expect(await store.read()).toBeUndefined();
  await store.write(reference);
  await prepareRecoveryPanel(database);
  expect(await new SqlRecoveryPanelStore(database).read()).toEqual(reference);
  expect(rows('bot_panels')).toHaveLength(1);
});

it('rejects a partial persisted reference', async () => {
  const { database, seed, rows } = memoryDatabase();
  await seed('bot_panels', { key: 'recovery', chat_id: '-100', message_id: '' });
  await expect(prepareRecoveryPanel(database)).rejects.toThrow('Invalid');
  expect(rows('bot_panels')).toHaveLength(1);
});

it.each([
  { chat_id: '-100', message_id: '0' },
  { chat_id: '0', message_id: '12' },
  { chat_id: '@other', message_id: '12' },
  { chat_id: '-100', message_id: '1.5' },
  { chat_id: '-100', message_id: '9007199254740993' },
])('rejects invalid reference %j', (data) => {
  expect(() => parseRecoveryPanelReference(data)).toThrow('Invalid');
});
