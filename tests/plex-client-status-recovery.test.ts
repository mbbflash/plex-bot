import type { PlexEnvironment } from '../src/config/environment';
import { PlexClient } from '../src/infrastructure/plex-client';
import type { PlexEndpointResolver } from '../src/infrastructure/plex-endpoint';

const config: PlexEnvironment = {
  token: 'top-secret-token',
  discoveryToken: 'discovery-secret',
  allowRelay: false,
  machineId: 'matflix-machine',
  movieLibraryIds: ['1'],
  showLibraryIds: ['2'],
};

const stale = { baseUrl: 'https://stale.hash.plex.direct:32400', origin: 'direct' as const };
const fresh = { baseUrl: 'https://fresh.hash.plex.direct:32400', origin: 'direct' as const };

const json = (): Response =>
  new Response(JSON.stringify({ MediaContainer: { machineIdentifier: config.machineId } }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });

const pendingUntilAborted = (
  _input: string | URL | Request,
  options?: RequestInit
): Promise<Response> =>
  new Promise((_resolve, reject) => {
    const signal = options?.signal;
    if (signal?.aborted) {
      reject(signal.reason);
      return;
    }
    signal?.addEventListener('abort', () => reject(signal.reason), { once: true });
  });

it('invalidates a timed-out cached endpoint and verifies a rediscovered endpoint', async () => {
  let current = stale;
  const resolver: PlexEndpointResolver = {
    resolve: jest.fn(async () => current),
    invalidate: jest.fn(() => {
      current = fresh;
    }),
  };
  const fetcher = jest.fn(pendingUntilAborted).mockImplementationOnce(pendingUntilAborted);
  fetcher.mockResolvedValueOnce(json());
  const client = new PlexClient(config, fetcher, {
    timeoutMs: 50,
    probeTimeoutMs: [5, 10],
    resolver,
  });

  await expect(client.probeServer()).resolves.toBeUndefined();

  expect(resolver.invalidate).toHaveBeenCalledWith(stale, 'timeout');
  expect(resolver.resolve).toHaveBeenCalledTimes(2);
  expect(fetcher.mock.calls.map(([url]) => new URL(String(url)).origin)).toEqual([
    stale.baseUrl,
    fresh.baseUrl,
  ]);
});

it('invalidates after the overall budget expires without starting another attempt', async () => {
  const resolver: PlexEndpointResolver = {
    resolve: jest.fn(async () => stale),
    invalidate: jest.fn(),
  };
  const controller = new AbortController();
  const client = new PlexClient(config, jest.fn(pendingUntilAborted), {
    timeoutMs: 50,
    probeTimeoutMs: [25, 25],
    resolver,
  });

  const pending = client.probeServer(controller.signal);
  controller.abort(new DOMException('overall deadline', 'TimeoutError'));

  await expect(pending).rejects.toMatchObject({ reason: 'timeout', endpointFailure: true });
  expect(resolver.invalidate).toHaveBeenCalledWith(stale, 'timeout');
  expect(resolver.resolve).toHaveBeenCalledTimes(1);
});

it('uses the second-attempt deadline and never performs a third probe', async () => {
  const resolver: PlexEndpointResolver = {
    resolve: jest.fn().mockResolvedValueOnce(stale).mockResolvedValueOnce(fresh),
    invalidate: jest.fn(),
  };
  const fetcher = jest
    .fn()
    .mockRejectedValueOnce(new TypeError('stale endpoint'))
    .mockImplementationOnce(pendingUntilAborted);
  const client = new PlexClient(config, fetcher, {
    timeoutMs: 50,
    probeTimeoutMs: [20, 5],
    resolver,
  });

  await expect(client.probeServer()).rejects.toMatchObject({ reason: 'timeout' });

  expect(fetcher).toHaveBeenCalledTimes(2);
  expect(resolver.resolve).toHaveBeenCalledTimes(2);
  expect(resolver.invalidate).toHaveBeenCalledTimes(2);
});
