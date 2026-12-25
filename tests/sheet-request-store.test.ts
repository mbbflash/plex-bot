// Mock google-spreadsheet and google-auth-library so the Sheet
// constructor does no network I/O and needs no real credentials.
jest.mock('google-spreadsheet', () => ({
  GoogleSpreadsheet: jest.fn().mockImplementation(() => ({
    loadInfo: jest.fn().mockResolvedValue(undefined),
    sheetsById: { 0: {} },
  })),
}));

jest.mock('google-auth-library', () => ({
  JWT: jest.fn(),
}));

import { SheetRequestStore } from '../src/infrastructure/sheet-request-store';
import { RequestRecord } from '../src/domain/request';

process.env.GOOGLE_SERVICE_ACCOUNT_JSON = JSON.stringify({
  client_email: 'bot@example.iam.gserviceaccount.com',
  private_key: 'fake-key',
});
process.env.GOOGLE_SPREADSHEET_ID = 'test-spreadsheet';

// v5 rows expose values through get()/toObject() instead of plain properties.
const makeRow = (data: Record<string, string>) => ({
  get: (key: string) => data[key],
  toObject: () => ({ ...data }),
});

const buildSheet = (rows: Record<string, string>[]) => {
  const sheet = new SheetRequestStore({} as never);
  sheet.loadSheet = jest.fn().mockResolvedValue({
    getRows: jest.fn().mockResolvedValue(rows.map(makeRow)),
  }) as unknown as SheetRequestStore['loadSheet'];
  return sheet;
};

const mutableRow = (data: Record<string, string>) => ({
  ...makeRow(data),
  set: jest.fn((key: string, value: string) => {
    data[key] = value;
  }),
  assign: jest.fn((update: Record<string, string>) => Object.assign(data, update)),
  save: jest.fn().mockResolvedValue(undefined),
});

describe('hasPendingRecovery', () => {
  it.each<Record<string, string>>([
    {},
    { delivery_status: 'pending', delivery_next_retry_at: '2099-01-01T00:00:00Z' },
    { delivery_status: 'sending', delivery_attempts: '5' },
  ])('keeps legacy or retryable backlog active: %j', async (row) => {
    expect(await buildSheet([{ id: 'a', status: 'attesa', ...row }]).hasPendingRecovery()).toBe(
      true
    );
  });

  it('excludes delivered, closed and exhausted rows from an empty backlog', async () => {
    const sheet = buildSheet([
      { id: 'a', delivery_status: 'delivered' },
      { id: 'b', delivery_status: 'failed' },
      { id: 'c', status: 'completata', delivery_status: 'pending' },
      { id: 'd', status: 'declinata' },
    ]);
    expect(await sheet.hasPendingRecovery()).toBe(false);
    expect(await buildSheet([]).hasPendingRecovery()).toBe(false);
  });
});

describe('getRowsByUser', () => {
  it('returns rows where the uid appears in the & separated users column', async () => {
    const sheet = buildSheet([
      { id: 'a', users: '111&222' },
      { id: 'b', users: '333' },
      { id: 'c', users: '222' },
    ]);
    const result = await sheet.getRowsByUser(222);
    expect(result.map((r) => r.id)).toEqual(['a', 'c']);
  });

  it('matches on exact ids, not substrings', async () => {
    const sheet = buildSheet([
      { id: 'a', users: '1122' },
      { id: 'b', users: '22' },
    ]);
    const result = await sheet.getRowsByUser(22);
    expect(result.map((r) => r.id)).toEqual(['b']);
  });

  it('reads enriched and legacy rows with optional metadata', async () => {
    const sheet = buildSheet([
      { id: 'a', madeby: 'alice', users: '22', timestamp: 'legacy' },
      {
        id: 'b',
        madeby: 'bob',
        users: '22',
        timestamp: '2026-07-18T12:00:00.000Z',
        title: 'Matrix',
        year: '1999',
        content_type: 'movie',
        metadata_updated_at: '2026-07-18T12:01:00.000Z',
      },
    ]);

    const [legacy, enriched] = await sheet.getRowsByUser(22);

    expect(legacy).toEqual(
      expect.objectContaining({ id: 'a', title: undefined, metadata_updated_at: undefined })
    );
    expect(enriched).toEqual(
      expect.objectContaining({
        title: 'Matrix',
        year: '1999',
        content_type: 'movie',
      })
    );
  });
});

it('selects one due open delivery, including legacy rows, and excludes failed or closed rows', async () => {
  const sheet = buildSheet([
    { id: 'failed', delivery_status: 'failed' },
    { id: 'closed', status: 'completata', delivery_status: 'pending' },
    { id: 'future', delivery_status: 'sending', delivery_next_retry_at: '2026-10-04T12:01:00Z' },
    { id: 'legacy' },
    { id: 'due', delivery_status: 'pending', delivery_attempts: '2' },
  ]);
  await expect(
    sheet.getRecoverableRequests(Date.parse('2026-10-04T12:00:00Z'))
  ).resolves.toMatchObject([{ id: 'legacy' }]);
});

describe('getRow', () => {
  it('returns the open row for an id and ignores closed rows', async () => {
    const sheet = buildSheet([
      { id: 'x', status: 'completata', users: '1' },
      { id: 'x', status: '', users: '2' },
    ]);
    const row = (await sheet.getRow({ id: 'x' })) as RequestRecord;
    expect(row.status).toBe('');
    expect(row.users).toBe('2');
  });

  it('distinguishes seasons and whole-content rows for the same id', async () => {
    const sheet = buildSheet([
      { id: 'x', season: '', status: '', users: '1' },
      { id: 'x', season: '3', status: '', users: '2' },
      { id: 'x', season: '4', status: '', users: '3' },
    ]);
    await expect(sheet.getRow({ id: 'x' })).resolves.toMatchObject({ users: '1' });
    await expect(sheet.getRow({ id: 'x', season: 3 })).resolves.toMatchObject({
      users: '2',
      season: 3,
    });
    await expect(sheet.getRow({ id: 'x', season: 4 })).resolves.toMatchObject({ users: '3' });
  });

  it('allows a new open season request when only closed history exists', async () => {
    const sheet = buildSheet([
      { id: 'x', season: '3', status: 'completata', users: '1' },
      { id: 'x', season: '4', status: '', users: '2' },
    ]);
    await expect(sheet.getRow({ id: 'x', season: 3 })).resolves.toBeUndefined();
  });

  it('returns undefined when only closed rows exist for an id', async () => {
    const sheet = buildSheet([{ id: 'x', status: 'declinata', users: '1' }]);
    expect(await sheet.getRow({ id: 'x' })).toBeUndefined();
  });

  it('matches a localized presentation URL to a legacy storage key', async () => {
    const sheet = buildSheet([
      { id: 'imdb.com/title/tt0133093', status: '', users: '1', timestamp: 'created' },
    ]);

    await expect(sheet.getRow({ id: 'https://www.imdb.com/it/title/tt0133093/' })).resolves.toEqual(
      expect.objectContaining({ id: 'imdb.com/title/tt0133093' })
    );
  });
});

describe('addUser', () => {
  it('updates only the open row when closed history exists', async () => {
    const closed: Record<string, string> = { id: 'x', status: 'completata', users: '1' };
    const open: Record<string, string> = { id: 'x', status: '', users: '2' };
    const rows = [mutableRow(closed), mutableRow(open)];
    const sheet = new SheetRequestStore({} as never);
    sheet.loadSheet = jest.fn().mockResolvedValue({
      getRows: jest.fn().mockResolvedValue(rows),
    }) as unknown as SheetRequestStore['loadSheet'];
    await sheet.addUser({ id: 'x' }, 3);
    expect(closed.users).toBe('1');
    expect(open.users).toBe('2&3');
  });

  it('updates only the matching open season', async () => {
    const season3: Record<string, string> = { id: 'x', season: '3', status: '', users: '1' };
    const season4: Record<string, string> = { id: 'x', season: '4', status: '', users: '2' };
    const rows = [mutableRow(season3), mutableRow(season4)];
    const sheet = new SheetRequestStore({} as never);
    sheet.loadSheet = jest.fn().mockResolvedValue({
      getRows: jest.fn().mockResolvedValue(rows),
    }) as unknown as SheetRequestStore['loadSheet'];
    await sheet.addUser({ id: 'x', season: 4 }, 3);
    expect(season3.users).toBe('1');
    expect(season4.users).toBe('2&3');
  });
});

describe('updateMetadata', () => {
  it('uses the immutable ID when timestamps collide and rejects ambiguous legacy rows', async () => {
    const data = [
      { id: 'x', timestamp: 'same', request_id: 'one', users: '7' },
      { id: 'x', timestamp: 'same', request_id: 'two', users: '8' },
    ];
    const rows = data.map(mutableRow);
    const sheet = new SheetRequestStore({} as never);
    sheet.loadSheet = jest.fn().mockResolvedValue({ getRows: jest.fn().mockResolvedValue(rows) });
    await sheet.updateMetadata(
      { id: 'x', timestamp: 'same', request_id: 'two' },
      { title: 'Second' }
    );
    expect(rows[0].assign).not.toHaveBeenCalled();
    expect(rows[1].assign).toHaveBeenCalledWith({ title: 'Second' });
    await expect(
      sheet.updateMetadata({ id: 'x', timestamp: 'same' }, { title: 'Ambiguous' })
    ).rejects.toThrow('Ambiguous');
  });
  it('targets one legacy row by canonical IMDb id and timestamp', async () => {
    const closed: Record<string, string> = {
      id: 'imdb.com/title/tt0133093',
      timestamp: 'old',
      status: 'completata',
      users: '1',
    };
    const open: Record<string, string> = {
      id: 'imdb.com/title/tt0133093',
      timestamp: 'new',
      status: '',
      users: '2',
    };
    const rows = [mutableRow(closed), mutableRow(open)];
    const sheet = new SheetRequestStore({} as never);
    sheet.loadSheet = jest.fn().mockResolvedValue({
      getRows: jest.fn().mockResolvedValue(rows),
    }) as unknown as SheetRequestStore['loadSheet'];

    await sheet.updateMetadata(
      { id: 'https://www.imdb.com/it/title/tt0133093/', timestamp: 'new' },
      { title: 'Matrix', content_type: 'movie' }
    );

    expect(closed.title).toBeUndefined();
    expect(open).toEqual(expect.objectContaining({ title: 'Matrix', content_type: 'movie' }));
  });

  it('applies partial metadata updates without changing request identity fields', async () => {
    const data: Record<string, string> = {
      id: 'imdb.com/title/tt0133093',
      timestamp: 'created',
      madeby: 'alice',
      users: '7',
      status: 'attesa',
      title: 'Matrix',
    };
    const row = mutableRow(data);
    const sheet = new SheetRequestStore({} as never);
    sheet.loadSheet = jest.fn().mockResolvedValue({
      getRows: jest.fn().mockResolvedValue([row]),
    }) as unknown as SheetRequestStore['loadSheet'];

    await sheet.updateMetadata(
      { id: data.id, timestamp: data.timestamp },
      { year: '1999', metadata_updated_at: '2026-07-18T12:00:00.000Z' }
    );

    expect(data).toEqual(
      expect.objectContaining({
        id: 'imdb.com/title/tt0133093',
        timestamp: 'created',
        madeby: 'alice',
        users: '7',
        status: 'attesa',
        title: 'Matrix',
        year: '1999',
      })
    );
  });
});

it('rejects duplicate legacy message references and preserves another reopened instance', async () => {
  const first = mutableRow({
    id: 'x',
    request_id: 'old',
    chat_id: '-100',
    msg_id: '100',
    status: '',
  });
  const second = mutableRow({
    id: 'x',
    request_id: 'new',
    chat_id: '-100',
    msg_id: '200',
    status: '',
  });
  const sheet = new SheetRequestStore({} as never);
  sheet.loadSheet = jest
    .fn()
    .mockResolvedValue({ getRows: jest.fn().mockResolvedValue([first, second]) });
  await sheet.updateRequest({ request_id: 'old' }, { status: 'completata' });
  expect(first.save).toHaveBeenCalled();
  expect(second.save).not.toHaveBeenCalled();
  await expect(sheet.getRow({ request_id: 'new' })).resolves.toMatchObject({ msg_id: '200' });
  await expect(sheet.updateRequest({ id: 'x' }, { status: 'declinata' })).rejects.toThrow('Stable');
  second.set('msg_id', '100');
  first.set('status', '');
  await expect(sheet.getRow({ chat_id: '-100', msg_id: '100' })).rejects.toThrow('Ambiguous');
});
