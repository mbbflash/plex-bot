import { RateLimit } from '../src/domain/rate-limit';
import { isPermanentTelegramFailure, safeError, withSafeErrors } from '../src/domain/safe-error';
import { singleLine } from '../src/domain/user-text';

const secret = '99:super-secret';

it('keeps only type, code and position of an error', async () => {
  const original = Object.assign(new TypeError(`failed for ${secret}`), {
    code: 'ECONNRESET',
    ctx: { api: { token: secret } },
  });
  for (const error of [original, { error: original, ctx: { token: secret } }]) {
    const safe = safeError(error);
    expect(safe.message).toBe('TypeError ECONNRESET');
    expect(safe.stack).toContain('    at ');
    expect(JSON.stringify([safe, safe.stack, Object.entries(safe)])).not.toContain('super-secret');
  }
  expect(safeError({ error_code: 429 }).message).toBe('Error 429');
  expect(safeError({ code: `x ${secret}` }).message).toBe('Error');
  expect(safeError(secret).message).toBe('Error');
  await expect(withSafeErrors(() => Promise.reject(original))).rejects.toThrow(
    'TypeError ECONNRESET'
  );
  await expect(withSafeErrors(async () => 3)).resolves.toBe(3);
});

it('separates refusals that will repeat from temporary ones', () => {
  expect([400, 403].map((code) => isPermanentTelegramFailure({ error_code: code }))).toEqual([
    true,
    true,
  ]);
  expect(
    [{ error_code: 429 }, new Error('x'), undefined].some((error) =>
      isPermanentTelegramFailure(error)
    )
  ).toBe(false);
});

it('limits each sender on its own and forgets old windows', () => {
  let now = 0;
  const limit = new RateLimit(2, 1_000, () => now);
  expect([1, 2, 3].map(() => limit.allows('a'))).toEqual([true, true, false]);
  expect(limit.allows('b')).toBe(true);
  now = 1_000;
  expect(limit.allows('a')).toBe(true);
  for (let sender = 0; sender < 3_000; sender++) {
    limit.allows(`many-${sender}`);
  }
  expect((limit as unknown as { windows: Map<string, unknown> }).windows.size).toBe(1_000);
});

it('keeps free text on one line', () => {
  expect(singleLine('  a\nb\u202e\u200b c  ', 10)).toBe('a b c');
  expect(singleLine('😀😀😀', 2)).toBe('😀😀');
});
