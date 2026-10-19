import { SheetRequestStore } from '../src/infrastructure/sheet-request-store';
import { buildRequestHistoryView } from '../src/bot/request-history';
import { sheetMemory } from './support/sheet-memory';

const row = (number = 1) => ({
  request_id: `request-${number}`,
  id: `tt123456${number}`,
  users: '7',
  madeby: 'alice',
  timestamp: '2026-10-01T12:00:00Z',
  status: '' as const,
});

it('reads a five-row history page once while persisting all enrichment results', async () => {
  const h = sheetMemory(Array.from({ length: 5 }, (_, index) => row(index + 1)));
  const store = new SheetRequestStore(h.doc);
  const metadata = {
    find: jest.fn(async () => ({
      status: 'available' as const,
      title: 'Title',
      contentType: 'movie' as const,
      year: 2020,
      acquiredAt: new Date().toISOString(),
    })),
  };
  await buildRequestHistoryView(7, { filter: 'active', pageIndex: 0 }, { store, metadata });
  expect(h.raw.loadInfo).toHaveBeenCalledTimes(1);
  expect(h.requestSheet.getRows).toHaveBeenCalledTimes(1);
  expect(h.requestSheet.data.every((item) => item.title === 'Title')).toBe(true);
  h.requestSheet.data.push(row(6));
  const next = await buildRequestHistoryView(
    7,
    { filter: 'all', pageIndex: 1 },
    { store, metadata }
  );
  expect(next.text).toContain('tt1234566');
  expect(h.requestSheet.getRows).toHaveBeenCalledTimes(2);
});

it('discards mutated snapshots after a failed save', async () => {
  const h = sheetMemory([row()]);
  const store = new SheetRequestStore(h.doc);
  await store.withReadScope(async () => {
    await store.getRow({ request_id: 'request-1' });
    h.faults.save = true;
    await expect(
      store.updateRequest({ request_id: 'request-1' }, { status: 'attesa' })
    ).rejects.toThrow('save failed');
    expect((await store.getRow({ request_id: 'request-1' }))?.status).toBe('');
  });
  expect(h.requestSheet.getRows).toHaveBeenCalledTimes(2);
});

it('rereads an ambiguous append rather than retrying or trusting cached absence', async () => {
  const h = sheetMemory();
  const store = new SheetRequestStore(h.doc);
  h.faults.append = true;
  await store.withReadScope(async () => {
    expect(await store.getRow({ request_id: 'request-1' })).toBeUndefined();
    await store.saveRequest(row());
    expect(await store.getRow({ request_id: 'request-1' })).toMatchObject(row());
  });
  expect(h.requestSheet.data).toHaveLength(1);
  expect(h.requestSheet.addRow).toHaveBeenCalledTimes(1);
  expect(h.requestSheet.getRows).toHaveBeenCalledTimes(2);
});
jest.mock('google-spreadsheet', () => ({ GoogleSpreadsheet: jest.fn() }));
jest.mock('google-auth-library', () => ({ JWT: jest.fn() }));
