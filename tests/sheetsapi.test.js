// Mock google-spreadsheet so the Sheet constructor does no network I/O.
jest.mock('google-spreadsheet', () => ({
  GoogleSpreadsheet: jest.fn().mockImplementation(() => ({
    useServiceAccountAuth: jest.fn(),
    loadInfo: jest.fn().mockResolvedValue(),
    sheetsById: { 0: {} },
  })),
}));

// The constructor requires the service-account credentials file.
jest.mock('../product-dealer-bot-84bd072ff700.json', () => ({}), { virtual: true });

const { Sheet } = require('../modules/sheetsapi');

const buildSheet = (rows) => {
  const sheet = new Sheet();
  sheet.loadSheet = jest.fn().mockResolvedValue({ getRows: jest.fn().mockResolvedValue(rows) });
  return sheet;
};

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
});

describe('getRow', () => {
  it('returns the open row for an id and ignores closed rows', async () => {
    const sheet = buildSheet([
      { id: 'x', status: 'completata', users: '1' },
      { id: 'x', status: '', users: '2' },
    ]);
    const row = await sheet.getRow({ id: 'x' });
    expect(row.status).toBe('');
    expect(row.users).toBe('2');
  });

  it('returns false when only closed rows exist for an id', async () => {
    const sheet = buildSheet([{ id: 'x', status: 'declinata', users: '1' }]);
    expect(await sheet.getRow({ id: 'x' })).toBe(false);
  });
});
