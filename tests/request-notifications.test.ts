import { randomUUID } from 'node:crypto';
import type { CallbackQuery } from 'grammy/types';
import { handleLogChannelCallback } from '../src/bot/handlers/log-channel-handler';
import { recoverRequestLogs } from '../src/bot/request-log-delivery';
import {
  legacyRecoveryPending,
  requestNotificationEvents,
} from '../src/domain/request-notifications';
import type { RequestRecord } from '../src/domain/request';
import { buildApi, buildStore } from './support/present-series';

const setup = () => {
  const row: RequestRecord = {
    request_id: randomUUID(),
    id: 'tt1234567',
    madeby: 'alice',
    users: '7&8',
    timestamp: new Date().toISOString(),
    chat_id: '-100',
    msg_id: '200',
    delivery_status: 'delivered',
  };
  const store = buildStore();
  store.getRow.mockImplementation(async () => structuredClone(row));
  store.updateRequest.mockImplementation(async (_selector, update) => {
    Object.assign(row, update);
  });
  store.getRecoverableRequests = jest.fn(async () => []);
  store.getNotificationRequests = jest.fn(async (now) =>
    legacyRecoveryPending(row, now) ? [structuredClone(row)] : []
  );
  const { api, methods } = buildApi();
  const deps = { api, store, logChannel: '-100' };
  const query = {
    id: 'action-1',
    data: `rq:${row.request_id}:s`,
    from: { id: 99 },
    message: { message_id: 200, chat: { id: -100 }, text: 'Richiede: tt1234567\nStato: 📨 Nuova' },
  } as CallbackQuery;
  return { row, store, deps, methods, query };
};

afterEach(() => jest.restoreAllMocks());

it('persists status, action and recipient events before any Telegram operation', async () => {
  const h = setup();
  await handleLogChannelCallback(h.query, h.deps);
  const change = h.store.updateRequest.mock.calls[0][1];
  expect(change).toMatchObject({ status: 'completata', action_ids: '["action-1"]' });
  expect(requestNotificationEvents(change.episode_events)).toHaveLength(2);
  expect(h.store.updateRequest.mock.invocationCallOrder[0]).toBeLessThan(
    h.methods.editMessageText.mock.invocationCallOrder[0]
  );
  expect(h.store.updateRequest.mock.invocationCallOrder[0]).toBeLessThan(
    h.methods.sendMessage.mock.invocationCallOrder[0]
  );
});

it('recovers one failed recipient after reconstruction without resending successful notifications', async () => {
  const h = setup();
  const time = Date.now();
  const clock = jest.spyOn(Date, 'now').mockReturnValue(time);
  h.methods.sendMessage
    .mockResolvedValueOnce({ chat: { id: 7 }, message_id: 1 })
    .mockRejectedValueOnce(new Error('offline'));
  await handleLogChannelCallback(h.query, h.deps);
  expect(h.row.status).toBe('completata');
  expect(requestNotificationEvents(h.row.episode_events).map((event) => event.delivered)).toEqual([
    true,
    false,
  ]);
  await handleLogChannelCallback(h.query, h.deps);
  expect(h.methods.sendMessage).toHaveBeenCalledTimes(2);
  clock.mockReturnValue(time + 60_001);
  const restarted = buildApi();
  await recoverRequestLogs({ ...h.deps, api: restarted.api }, time + 60_001);
  expect(restarted.methods.sendMessage).toHaveBeenCalledTimes(1);
  expect(restarted.methods.sendMessage.mock.calls[0][0]).toBe(8);
  expect(legacyRecoveryPending(h.row)).toBe(false);
  expect(requestNotificationEvents(h.row.episode_events)).toHaveLength(2);
});

it('delivers notifications despite panel failure and recovers the closed panel later', async () => {
  const h = setup();
  const time = Date.now();
  const clock = jest.spyOn(Date, 'now').mockReturnValue(time);
  h.methods.editMessageText.mockRejectedValueOnce(new Error('offline'));
  await handleLogChannelCallback(h.query, h.deps);
  expect(h.methods.sendMessage).toHaveBeenCalledTimes(2);
  expect(h.row.delivery_status).toBe('pending');
  expect(legacyRecoveryPending(h.row)).toBe(true);
  clock.mockReturnValue(time + 60_001);
  await recoverRequestLogs(h.deps, time + 60_001);
  expect(h.row.delivery_status).toBe('delivered');
  expect(h.methods.sendMessage).toHaveBeenCalledTimes(2);
});

it('records blocked recipients as failed while continuing with the remaining recipients', async () => {
  const h = setup();
  h.methods.sendMessage.mockRejectedValueOnce({ error_code: 403 });
  await handleLogChannelCallback(h.query, h.deps);
  const events = requestNotificationEvents(h.row.episode_events);
  expect(events[0]).toMatchObject({ failed: true, attempts: 1 });
  expect(events[1].delivered).toBe(true);
  expect(legacyRecoveryPending(h.row)).toBe(false);
});

it('retains committed events when notification bookkeeping fails', async () => {
  const h = setup();
  const update = h.store.updateRequest.getMockImplementation()!;
  h.store.updateRequest.mockImplementation(async (selector, change) => {
    if (change.episode_events && !change.status) {
      throw new Error('Sheets unavailable');
    }
    await update(selector, change);
  });
  await expect(handleLogChannelCallback(h.query, h.deps)).rejects.toThrow('Sheets unavailable');
  expect(h.row.status).toBe('completata');
  expect(requestNotificationEvents(h.row.episode_events).every((event) => !event.delivered)).toBe(
    true
  );
  expect(h.methods.sendMessage).not.toHaveBeenCalled();
  h.store.updateRequest.mockImplementation(update);
  await recoverRequestLogs(h.deps);
  expect(h.methods.sendMessage).toHaveBeenCalledTimes(2);
});
