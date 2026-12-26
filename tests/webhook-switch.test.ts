import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Api } from 'grammy';
import {
  checkData,
  previousWebhook,
  readPrevious,
  restorePrevious,
  savePrevious,
} from '../scripts/webhook-switch';
import type { SavedTables } from '../src/cloudflare/maintenance';
import { tableNames } from '../src/infrastructure/stored-tables';

const info = {
  url: 'https://old.test/bot',
  has_custom_certificate: false,
  pending_update_count: 0,
};

it('saves the previous server and gives it back exactly as it was', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'switch-'));
  const file = join(directory, 'previous.json');
  try {
    expect(() => readPrevious(7, file)).toThrow('no previous server');
    savePrevious(previousWebhook(7, info), file);
    expect(() => readPrevious(8, file)).toThrow('another Telegram bot');
    savePrevious(previousWebhook(7, info), file);
    const other = previousWebhook(7, { ...info, url: 'https://other.test/bot' });
    expect(() => savePrevious(other, file)).toThrow('a different server');
    expect(readPrevious(7, file).url).toBe(info.url);
    const setWebhook = jest.fn();
    await restorePrevious({ setWebhook } as unknown as Api, readPrevious(7, file), '');
    // Senza valori espliciti Telegram terrebbe i limiti del bot nuovo.
    expect(setWebhook).toHaveBeenCalledWith(info.url, { max_connections: 40, allowed_updates: [] });
    await restorePrevious({ setWebhook } as unknown as Api, readPrevious(7, file), 'secret');
    expect(setWebhook.mock.lastCall[1]).toMatchObject({ secret_token: 'secret' });
  } finally {
    rmSync(directory, { recursive: true });
  }
  expect(() => previousWebhook(7, { ...info, has_custom_certificate: true })).toThrow(
    'certificate'
  );
});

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
