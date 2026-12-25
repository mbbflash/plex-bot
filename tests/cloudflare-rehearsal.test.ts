import { rehearse, type Call } from '../scripts/database-rehearsal';
import { blockedUsers, keepBlocks } from '../scripts/database-source';
import { checkGoogle, checkTmdb } from '../scripts/staging-services';
import type { StagingConfig } from '../scripts/staging-config';
import type { SavedTables } from '../src/cloudflare/maintenance';
import { tableNames } from '../src/infrastructure/stored-tables';
import { copySheets } from './support/copy-sheets';

const request = (digit: string) => ({
  request_id: `${digit.repeat(8)}-1111-4111-8111-${digit.repeat(12)}`,
  id: `https://www.imdb.com/title/tt${digit.repeat(7)}`,
  users: '7',
  timestamp: '1700000000000',
  status: 'open',
});
const tablesWith = (...ids: string[]) =>
  ({
    ...Object.fromEntries(tableNames.map((name) => [name, []])),
    requests: ids.map(request),
  }) as unknown as SavedTables;

beforeEach(() => jest.spyOn(console, 'log').mockImplementation(() => {}));

const fakeBot = (
  initial: SavedTables,
  faults: { restore?: boolean; jurisdiction?: string } = {}
) => {
  let current = initial;
  const saved: SavedTables[] = [];
  const actions: string[] = [];
  const call: Call = async (step) => {
    actions.push(step.action);
    if (step.action === 'import') {
      saved.push(current);
      current = step.tables;
      return { ok: true, undo: String(saved.length - 1) };
    }
    if (step.action === 'restore' && !faults.restore) {
      current = saved[Number(step.to)];
    }
    return { ok: true, jurisdiction: faults.jurisdiction ?? 'eu', tables: current };
  };
  return { call, actions };
};

it('proves location, copy, import and restore', async () => {
  const tables = tablesWith('1', '2');
  const { call, actions } = fakeBot(tables);
  const { google: source } = copySheets({ requests: tables.requests });
  await expect(rehearse(call, source)).resolves.toEqual({
    jurisdiction: 'eu',
    sheetsCopy: 'verified',
    import: 'verified',
    restore: 'verified',
    requests: 2,
  });
  expect(actions).toEqual(['status', 'export', 'copy', 'import', 'export', 'restore', 'export']);
});

it('reports what failed in the rehearsal', async () => {
  const tables = tablesWith('1', '2');
  const elsewhere = fakeBot(tables, { jurisdiction: '' });
  await expect(rehearse(elsewhere.call)).rejects.toThrow('in the EU');
  await expect(rehearse(fakeBot(tablesWith()).call)).rejects.toThrow('at least one request');
  const { google: source } = copySheets({ requests: [request('1')] });
  await expect(rehearse(fakeBot(tables).call, source)).rejects.toThrow('Google Sheets copy');
  await expect(rehearse(fakeBot(tables, { restore: true }).call)).rejects.toThrow('restored data');
});

const config = (values: Partial<StagingConfig>) => values as StagingConfig;
const google = JSON.stringify({ client_email: 'bot@test.iam', private_key: 'private' });

it('prepares the spreadsheet and never prints the key', async () => {
  const { google: doc } = copySheets();
  const open = jest.fn(() => doc);
  await checkGoogle(config({ google: '' }), open);
  expect(open).not.toHaveBeenCalled();
  await checkGoogle(config({ google, spreadsheet: 'sheet' }), open);
  expect(open).toHaveBeenCalledWith(expect.anything(), 'sheet');
  const failing = checkGoogle(config({ google, spreadsheet: 'sheet' }), () => {
    throw new Error('private');
  });
  await expect(failing).rejects.toThrow('share it as editor with bot@test.iam');
  await expect(checkGoogle(config({ google: '{}' }), open)).rejects.toThrow('service account key');
});

const answers = (status: number, type: string) =>
  jest.fn(async (url: unknown) =>
    String(url).includes('themoviedb')
      ? new Response('{}', { status })
      : new Response('', { headers: { 'content-type': type } })
  ) as unknown as typeof fetch;

it('checks the TMDB token and a logo that Telegram accepts', async () => {
  const tmdb = config({ tmdbToken: 'token', tmdbLogo: 'https://logo.test/a.png' });
  await expect(checkTmdb(tmdb, answers(200, 'image/png'))).resolves.toBeUndefined();
  await expect(checkTmdb(tmdb, answers(401, 'image/png'))).rejects.toThrow('Read Access Token');
  await expect(checkTmdb(tmdb, answers(200, 'image/svg+xml'))).rejects.toThrow('PNG or JPEG');
});

const person = (user_id: string, status: string) => ({ user_id, status });

it('never gives access back to people excluded after the imported copy', () => {
  const source = {
    ...tablesWith('1'),
    bot_users: [person('7', 'approved'), person('8', 'approved'), person('9', 'denied')],
  };
  const current = {
    ...tablesWith('1'),
    bot_users: [person('8', 'revoked'), person('9', 'denied'), person('10', 'denied')],
  };
  const { tables, kept } = keepBlocks(source, current);
  expect(kept).toBe(2);
  expect(tables.bot_users).toEqual([
    person('7', 'approved'),
    person('9', 'denied'),
    person('8', 'revoked'),
    person('10', 'denied'),
  ]);
  expect([...blockedUsers(tables).keys()]).toEqual(['9', '8', '10']);
});
