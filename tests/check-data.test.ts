import { checkData } from '../scripts/check-data';
import type { SavedTables } from '../src/cloudflare/maintenance';
import { tableNames } from '../src/infrastructure/stored-tables';

const tables = (requests: Record<string, string>[], bot_users: Record<string, string>[] = []) =>
  ({
    ...Object.fromEntries(tableNames.map((name) => [name, []])),
    requests,
    bot_users,
  }) as unknown as SavedTables;

it('moves only when the data is still the one of the previous bot', async () => {
  const request = { request_id: 'a', users: '7' };
  const blocked = { user_id: '9', status: 'denied' };
  const report = { ok: true, jurisdiction: 'eu', asleep: true, rows: { requests: 1 } };
  const saved = tables([request], [blocked]);
  const call = jest.fn().mockResolvedValue({ ...report, tables: saved });
  const same = tables([request], [{ user_id: '9', status: 'approved' }]);
  await expect(checkData(call, same)).resolves.toEqual({
    rows: { requests: 1 },
    comparedWithSpreadsheet: true,
  });
  await expect(checkData(call, tables([{ ...request, users: '7&8' }]))).rejects.toThrow(
    'changed requests after the import'
  );
  await expect(checkData(call, tables([request, { request_id: 'b' }]))).rejects.toThrow(
    'import again'
  );
  call.mockResolvedValue({ ...report, tables: saved, asleep: false });
  await expect(checkData(call)).rejects.toThrow('not waiting');
  call.mockResolvedValue({ ...report, tables: saved, jurisdiction: undefined });
  await expect(checkData(call)).rejects.toThrow('EU');
});
