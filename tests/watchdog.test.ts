import { callWatchdog, watchdogConfig } from '../src/cloudflare/watchdog';
import { answerAddress, googleScript, scriptAddress } from './support/watchdog';

const secret = 'a'.repeat(64);
const publicKey = 'A'.repeat(400);
const values = {
  WATCHDOG_URL: scriptAddress,
  WATCHDOG_SECRET: secret,
  BACKUP_PUBLIC_KEY: publicKey,
};
const config = { url: scriptAddress, secret };

it('needs all three values or none, and only a Google address', () => {
  expect(watchdogConfig({})).toBeUndefined();
  expect(watchdogConfig(values)).toEqual({ ...config, publicKey });
  for (const wrong of [
    { WATCHDOG_URL: '' },
    { WATCHDOG_SECRET: 'short' },
    { BACKUP_PUBLIC_KEY: '' },
    { WATCHDOG_URL: scriptAddress.replace('https', 'http') },
    { WATCHDOG_URL: scriptAddress.replace('google.com', 'google.com.evil.test') },
    { WATCHDOG_URL: `https://evil.test/?${scriptAddress}` },
    { WATCHDOG_URL: scriptAddress.replace('/exec', '/dev') },
  ]) {
    expect(() => watchdogConfig({ ...values, ...wrong })).toThrow('together');
  }
});

it('sends the secret only to the script and follows its answer without it', async () => {
  const { fetcher, messages, asFetch } = googleScript();
  await callWatchdog(config, { kind: 'heartbeat', problems: [] }, asFetch);
  expect(messages).toEqual([{ kind: 'heartbeat', problems: [], secret }]);
  expect(fetcher.mock.calls.map(([url]) => url)).toEqual([scriptAddress, answerAddress]);
  expect(JSON.stringify(fetcher.mock.calls[1])).not.toContain(secret);
  expect(fetcher.mock.calls.every(([, init]) => init?.redirect === 'manual')).toBe(true);
});

it.each([
  'https://accounts.google.com/signin',
  'http://script.googleusercontent.com/x',
  'https://script.googleusercontent.com.evil.test/x',
  'https://evil.test@evil.test/',
])('does not follow a redirect to %s', async (location) => {
  const { fetcher, asFetch } = googleScript(location);
  await expect(callWatchdog(config, { kind: 'ping' }, asFetch)).rejects.toThrow('unavailable');
  expect(fetcher).toHaveBeenCalledTimes(1);
});

it('fails when the script refuses, breaks or answers too much', async () => {
  const refused = googleScript(undefined, () => ({ ok: false }));
  await expect(callWatchdog(config, { kind: 'ping' }, refused.asFetch)).rejects.toThrow('refused');
  const html = googleScript(undefined, () => '<html>Errore');
  await expect(callWatchdog(config, { kind: 'ping' }, html.asFetch)).rejects.toThrow('refused');
  const huge = googleScript(undefined, () => ({ ok: true, text: 'x'.repeat(20_000) }));
  await expect(callWatchdog(config, { kind: 'ping' }, huge.asFetch)).rejects.toThrow('too large');
  const direct = jest.fn(async () => Response.json({ ok: true })) as unknown as typeof fetch;
  await expect(callWatchdog(config, { kind: 'ping' }, direct)).rejects.toThrow('unavailable');
});
