import type { CallbackQuery } from 'grammy/types';
import { buildRequestRecord, type RequestRecord } from '../src/domain/request';
import { planRequestIdBackfill } from '../src/domain/request-id-backfill';
import { adminKeyboard, parseAdminAction } from '../src/bot/admin-actions';
import { handleLogChannelCallback } from '../src/bot/handlers/log-channel-handler';
import { buildApi, buildStore } from './support/present-series';

const uuid = '11111111-1111-4111-a111-111111111111';
const record = (season?: number): RequestRecord => ({
  request_id: uuid,
  id: 'imdb.com/title/tt1234567',
  season,
  madeby: 'alice',
  users: '7',
  timestamp: '2026-10-04T12:00:00Z',
  chat_id: '-100',
  msg_id: '200',
});
const query = (data: string, messageId = 200): CallbackQuery =>
  ({
    id: 'q',
    data,
    from: { id: 99 },
    message: {
      chat: { id: -100 },
      message_id: messageId,
      text: 'Richiede: imdb.com/title/tt1234567\nStagione: S03\nStato: 📨 Nuova',
    },
  }) as CallbackQuery;

it('gives reopenings distinct IDs and bounds every admin callback', () => {
  const source = { data: 'tt1234567', from: { id: 7, username: 'alice' }, message: { date: 1 } };
  expect(buildRequestRecord(source, '-100').request_id).not.toBe(
    buildRequestRecord(source, '-100').request_id
  );
  for (const button of adminKeyboard(record()).reply_markup.inline_keyboard.flat()) {
    expect(Buffer.byteLength(button.callback_data)).toBeLessThanOrEqual(64);
    expect(parseAdminAction(button.callback_data)?.requestId).toBe(uuid);
  }
  expect(parseAdminAction(`rq:${uuid}:invalid`)).toBeUndefined();
});

it.each([undefined, 3, 4])('rejects replaced or reopened logs for season %s', async (season) => {
  const store = buildStore();
  const { api, methods } = buildApi();
  store.getRow.mockResolvedValue(record(season));
  await handleLogChannelCallback(query(`rq:${uuid}:s`, 100), { api, store });
  expect(store.updateRequest).not.toHaveBeenCalled();
  expect(methods.sendMessage).not.toHaveBeenCalled();
  expect(methods.answerCallbackQuery).toHaveBeenCalledWith(
    'q',
    expect.objectContaining({ text: expect.stringContaining('non è più valido') })
  );
});

it.each(['completata', 'declinata', 'attesa'] as const)(
  'does not repeat state %s',
  async (status) => {
    const store = buildStore();
    const { api, methods } = buildApi();
    store.getRow.mockResolvedValue({ ...record(), status });
    await handleLogChannelCallback(query(`rq:${uuid}:${status === 'attesa' ? 'w' : 's'}`), {
      api,
      store,
    });
    expect(store.updateRequest).not.toHaveBeenCalled();
    expect(methods.sendMessage).not.toHaveBeenCalled();
  }
);

it('resolves new callbacks by ID without parsing the displayed title', async () => {
  const store = buildStore();
  const { api, methods } = buildApi();
  store.getRow.mockResolvedValue(record());
  await handleLogChannelCallback(query(`rq:${uuid}:s`), { api, store });
  expect(store.getRow).toHaveBeenCalledWith({ request_id: uuid });
  expect(store.updateRequest).toHaveBeenCalledWith(
    expect.objectContaining({ request_id: uuid }),
    expect.objectContaining({ status: 'completata' })
  );
  expect(methods.sendMessage).toHaveBeenCalledTimes(1);
});

it.each([undefined, { ...record(3), msg_id: undefined }])(
  'rejects legacy logs without a stable reference',
  async (row) => {
    const store = buildStore();
    const { api, methods } = buildApi();
    store.getRow.mockResolvedValue(row);
    await handleLogChannelCallback(query('success'), { api, store });
    expect(store.getRow).toHaveBeenCalledWith({ chat_id: '-100', msg_id: '200' });
    expect(store.updateRequest).not.toHaveBeenCalled();
    expect(methods.sendMessage).not.toHaveBeenCalled();
  }
);

it('plans an idempotent backfill, preserves history and reports collisions', () => {
  const rows = [{ id: 'tt1234567', users: '7&8', timestamp: 'date', status: 'completata' }];
  const first = planRequestIdBackfill(rows);
  expect(first.rows[0]).toMatchObject(rows[0]);
  expect(planRequestIdBackfill(first.rows).rows).toEqual(first.rows);
  expect(planRequestIdBackfill(rows).rows).toEqual(first.rows);
  expect(planRequestIdBackfill([first.rows[0], first.rows[0]]).collisions).toEqual([3]);
});
