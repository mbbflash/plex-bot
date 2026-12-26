import { requestCard } from '../src/bot/request-log-view';
jest.mock('../src/bot/delivery-metrics', () => ({ deliveryMetric: jest.fn() }));

import { deliverRequestLog, recoverRequestLogs } from '../src/bot/request-log-delivery';
import { deliveryMetric } from '../src/bot/delivery-metrics';
import { deliveryDue } from '../src/domain/request-delivery';
import type { RequestRecord } from '../src/domain/request';
import { createCallbackQueryHandler } from '../src/bot/handlers/callback-query-handler';
import { buildApi, buildStore, plexResult, query } from './support/present-series';
import { formatRequestHistoryPage } from '../src/domain/request-history-format';
import { buildRequestHistoryPage } from '../src/domain/request-history';

const NOW = Date.parse('2026-10-04T12:00:00Z');
const fixture = (extra: Partial<RequestRecord> = {}) => {
  const row: RequestRecord = {
    request_id: '11111111-1111-4111-a111-111111111111',
    id: 'imdb.com/title/tt1234567',
    madeby: 'alice',
    users: '7',
    timestamp: '2026-10-04T12:00:00Z',
    delivery_status: 'pending',
    ...extra,
  };
  const store = buildStore();
  store.getRow.mockImplementation(async () => ({ ...row }));
  store.updateRequest.mockImplementation(async (_selector, update) => {
    Object.assign(row, update);
  });
  store.getRecoverableRequests = jest.fn(async (now) =>
    deliveryDue(row, now) ? [{ ...row }] : []
  );
  const { api, methods } = buildApi();
  const dependencies = { api, store, logChannel: '-100' };
  return { row, store, methods, dependencies };
};

it('persists an attempt, sends without buttons, associates, activates, then marks delivered', async () => {
  const { row, store, methods, dependencies } = fixture();
  await expect(deliverRequestLog(row, dependencies, { now: NOW })).resolves.toBe(true);
  expect(methods.sendMessage.mock.calls[0][2]).not.toHaveProperty('reply_markup');
  expect(store.updateRequest.mock.calls.map((call) => call[1])).toEqual([
    {
      delivery_status: 'sending',
      delivery_attempts: 1,
      delivery_next_retry_at: '2026-10-04T12:01:00.000Z',
    },
    { chat_id: '-100', msg_id: '4321' },
    { delivery_status: 'delivered', delivery_attempts: 0, delivery_next_retry_at: '' },
  ]);
  expect(store.updateRequest.mock.invocationCallOrder[1]).toBeLessThan(
    methods.editMessageText.mock.invocationCallOrder[0]
  );
  expect(methods.editMessageText.mock.invocationCallOrder[0]).toBeLessThan(
    store.updateRequest.mock.invocationCallOrder[2]
  );
});

it('preserves a known reference after activation failure and repairs it after cold start', async () => {
  const { row, methods, dependencies } = fixture();
  methods.editMessageText.mockRejectedValueOnce(new Error('Telegram down'));
  expect(await deliverRequestLog(row, dependencies, { now: NOW })).toBe(false);
  expect(row).toMatchObject({ delivery_status: 'pending', msg_id: '4321' });
  await recoverRequestLogs(dependencies, NOW + 60_000);
  expect(row.delivery_status).toBe('delivered');
  expect(methods.sendMessage).toHaveBeenCalledTimes(1);
});

it('leaves an unknown send inert and obeys the persisted backoff', async () => {
  const { row, methods, dependencies } = fixture();
  methods.sendMessage.mockRejectedValueOnce(new Error('Unknown send outcome'));
  expect(await deliverRequestLog(row, dependencies, { now: NOW })).toBe(false);
  await recoverRequestLogs(dependencies, NOW + 59_000);
  expect(methods.sendMessage).toHaveBeenCalledTimes(1);
  expect(methods.editMessageText).not.toHaveBeenCalled();
  await recoverRequestLogs(dependencies, NOW + 60_000);
  expect(methods.sendMessage).toHaveBeenCalledTimes(2);
  expect(row.delivery_status).toBe('delivered');
});

it('keeps the old canonical reference when replacement association fails', async () => {
  const { row, store, methods, dependencies } = fixture({ chat_id: '-100', msg_id: '100' });
  store.updateRequest.mockImplementation(async (_selector, update) => {
    if (update.msg_id === '4321') {
      throw new Error('Association failed');
    }
    Object.assign(row, update);
  });
  expect(
    await deliverRequestLog(row, dependencies, { replace: true, explicit: true, now: NOW })
  ).toBe(false);
  expect(row.msg_id).toBe('100');
  expect(methods.sendMessage.mock.calls[0][2]).not.toHaveProperty('reply_markup');
  expect(methods.editMessageReplyMarkup).not.toHaveBeenCalled();
});

it('stops after five attempts and allows a fresh explicit recovery cycle', async () => {
  const { row, methods, dependencies } = fixture({ delivery_attempts: 4 });
  methods.sendMessage.mockRejectedValueOnce(new Error('Fail fifth'));
  expect(await deliverRequestLog(row, dependencies, { now: NOW })).toBe(false);
  expect(row).toMatchObject({ delivery_status: 'failed', delivery_attempts: 5 });
  await recoverRequestLogs(dependencies, NOW + 600_000);
  expect(methods.sendMessage).toHaveBeenCalledTimes(1);
  expect(deliveryMetric).toHaveBeenCalledWith('Failed');
  expect(await deliverRequestLog(row, dependencies, { explicit: true, now: NOW })).toBe(true);
  // Consegnato, il conto riparte da zero per la prossima modifica della scheda.
  expect(row.delivery_attempts).toBe(0);
});

it('marks an interrupted fifth attempt failed instead of blocking recovery forever', async () => {
  const { row, methods, dependencies } = fixture({
    delivery_status: 'sending',
    delivery_attempts: 5,
  });
  await recoverRequestLogs(dependencies, NOW);
  expect(row.delivery_status).toBe('failed');
  expect(methods.sendMessage).not.toHaveBeenCalled();
});

it('does not create open logs for closed or satisfied records', async () => {
  const { row, methods, dependencies } = fixture({ status: 'completata' });
  expect(await deliverRequestLog(row, dependencies, { explicit: true })).toBe(false);
  await recoverRequestLogs(dependencies, NOW);
  expect(methods.sendMessage).not.toHaveBeenCalled();
});

it('recreates a deleted known message on a later attempt, but accepts not-modified', async () => {
  const { row, methods, dependencies } = fixture({ chat_id: '-100', msg_id: '100' });
  methods.editMessageText.mockRejectedValueOnce({
    description: 'Bad Request: message to edit not found',
  });
  expect(await deliverRequestLog(row, dependencies, { now: NOW })).toBe(false);
  expect(row.msg_id).toBe('');
  methods.editMessageText.mockRejectedValueOnce({
    description: 'Bad Request: message is not modified',
  });
  expect(await deliverRequestLog(row, dependencies, { now: NOW + 60_000 })).toBe(true);
  expect(methods.sendMessage).toHaveBeenCalledTimes(1);
});

it('retains semantic snapshot and displays incomplete forwarding in history', () => {
  const { row } = fixture({
    season: 1,
    users: '7&8',
    log_kind: 'Episodi mancanti E03',
    log_coverage: 'E01, E02, E04',
    log_observed_at: '2026-10-01T12:00:00Z',
  });
  expect(requestCard(row).text).toContain('Da aggiungere, tutta la stagione');
  expect(requestCard(row).text).toContain('Su Plex ci sono gli episodi 1, 2, 4');
  expect(requestCard(row).text).toContain('e un’altra persona');
  expect(formatRequestHistoryPage(buildRequestHistoryPage([row], 'active', 0))).toContain(
    'Inoltro in attesa'
  );
});

it('never tells the user forwarding succeeded when the log send fails, including unknown Plex', async () => {
  const store = buildStore();
  const { api, methods } = buildApi();
  const send = methods.sendMessage.getMockImplementation()!;
  methods.sendMessage.mockImplementation((chat, text, options) =>
    chat === '-100' ? Promise.reject(new Error('Down')) : send(chat, text, options)
  );
  const handler = createCallbackQueryHandler({
    api,
    store,
    logChannel: '-100',
    plex: plexResult({ status: 'unknown', reason: 'network' }),
  });
  await handler(query('movie:tt1234567'));
  const feedback = methods.sendMessage.mock.calls
    .filter((call) => call[0] === 10)
    .map((call) => call[1])
    .join('\n');
  expect(feedback).toContain('Richiesta registrata');
  expect(feedback).not.toContain('inoltrata');
  expect(feedback).not.toContain('Ho comunque inoltrato');
});

it('emits recovery errors without hiding storage failures', async () => {
  const { store, dependencies } = fixture();
  jest.mocked(store.getRecoverableRequests!).mockRejectedValueOnce(new Error('Sheets down'));
  await expect(recoverRequestLogs(dependencies)).rejects.toThrow('Sheets down');
  expect(deliveryMetric).toHaveBeenCalledWith('RecoveryError');
});
