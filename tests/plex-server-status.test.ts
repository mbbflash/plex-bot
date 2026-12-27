import { disabledPlexServerStatus } from '../src/domain/plex-server-status';
import type { PlexClient } from '../src/infrastructure/plex-client';
import { PlexClientError } from '../src/infrastructure/plex-client-error';
import { LivePlexServerStatus } from '../src/infrastructure/plex-server-status';

const buildClient = (probe = jest.fn().mockResolvedValue(undefined)) =>
  ({ probeServer: probe }) as unknown as PlexClient;

it('returns unknown without network calls when Plex is disabled', async () => {
  await expect(disabledPlexServerStatus.check()).resolves.toBe('unknown');
});

it('repeats the last answer for a few seconds, then probes again', async () => {
  const probe = jest.fn().mockResolvedValue(undefined);
  let now = 1_000;
  const status = new LivePlexServerStatus(buildClient(probe), { now: () => now });

  await expect(status.check()).resolves.toBe('up');
  await expect(status.check()).resolves.toBe('up');
  expect(probe).toHaveBeenCalledTimes(1);

  now = 21_000;
  await expect(status.check()).resolves.toBe('up');
  expect(probe).toHaveBeenCalledTimes(2);
});

it('uses an eight-second budget by default', async () => {
  const timeout = jest.spyOn(AbortSignal, 'timeout');
  const status = new LivePlexServerStatus(buildClient());

  await expect(status.check()).resolves.toBe('up');

  expect(timeout).toHaveBeenCalledWith(8_000);
  timeout.mockRestore();
});

it('coalesces only concurrent probes', async () => {
  let finish: (() => void) | undefined;
  const probe = jest.fn(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      })
  );
  const status = new LivePlexServerStatus(buildClient(probe));

  const first = status.check();
  const second = status.check();
  finish?.();

  await expect(Promise.all([first, second])).resolves.toEqual(['up', 'up']);
  expect(probe).toHaveBeenCalledTimes(1);
});

it.each(['network', 'timeout', 'http'] as const)(
  'maps qualifying %s exhaustion to unreachable',
  async (reason) => {
    const error = new PlexClientError(reason, true);
    const status = new LivePlexServerStatus(buildClient(jest.fn().mockRejectedValue(error)));

    await expect(status.check()).resolves.toBe('unreachable');
  }
);

it.each(['http', 'invalid-response', 'server-mismatch'] as const)(
  'maps non-qualifying %s failures to unknown',
  async (reason) => {
    const status = new LivePlexServerStatus(
      buildClient(jest.fn().mockRejectedValue(new PlexClientError(reason)))
    );

    await expect(status.check()).resolves.toBe('unknown');
  }
);

it('uses one deadline and emits only normalized diagnostics', async () => {
  const log = jest.fn();
  const probe = jest.fn(
    (signal?: AbortSignal) =>
      new Promise<void>((_resolve, reject) => {
        signal?.addEventListener('abort', () => reject(new PlexClientError('timeout', true)), {
          once: true,
        });
      })
  );
  const status = new LivePlexServerStatus(buildClient(probe), { budgetMs: 5, log });

  await expect(status.check()).resolves.toBe('unreachable');

  expect(probe).toHaveBeenCalledWith(expect.any(AbortSignal));
  expect(log).toHaveBeenCalledWith({
    status: 'unreachable',
    durationMs: expect.any(Number),
    reason: 'timeout',
  });
  expect(JSON.stringify(log.mock.calls)).not.toMatch(/token|https?:|machine|32400/i);
});
