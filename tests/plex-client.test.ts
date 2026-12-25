import type { PlexEnvironment } from '../src/config/environment';
import { PlexClient } from '../src/infrastructure/plex-client';
import { PlexClientError } from '../src/infrastructure/plex-client-error';
import type { PlexEndpointResolver } from '../src/infrastructure/plex-endpoint';

const config: PlexEnvironment = {
  baseUrl: 'https://direct.plex.test:32400',
  token: 'top-secret-token',
  discoveryToken: 'discovery-secret',
  allowRelay: false,
  machineId: 'matflix-machine',
  movieLibraryIds: ['1'],
  showLibraryIds: ['2'],
};

const staticResolver = (): PlexEndpointResolver => ({
  resolve: async () => ({ baseUrl: config.baseUrl!, origin: 'static' }),
  invalidate: jest.fn(),
});

const buildClient = (fetcher: typeof fetch): PlexClient =>
  new PlexClient(config, fetcher, { timeoutMs: 5_000, resolver: staticResolver() });

const json = (MediaContainer: object, status = 200): Response =>
  new Response(JSON.stringify({ MediaContainer }), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const pendingUntilAborted = (
  _input: string | URL | Request,
  options?: RequestInit
): Promise<Response> => {
  const signal = options?.signal;
  if (signal?.aborted) {
    return Promise.reject(signal.reason);
  }
  return new Promise((_resolve, reject) => {
    signal?.addEventListener('abort', () => reject(signal.reason), { once: true });
  });
};

describe('PlexClient', () => {
  it('uses only the configured server, secret header, JSON accept and no redirects', async () => {
    const fetcher = jest.fn().mockResolvedValue(json({ machineIdentifier: 'matflix-machine' }));
    const client = buildClient(fetcher);

    await client.verifyServer();

    const [url, options] = fetcher.mock.calls[0] as [URL, RequestInit];
    expect(url.origin).toBe('https://direct.plex.test:32400');
    expect(url.toString()).not.toContain(config.token);
    expect(url.hostname).not.toBe('plex.tv');
    expect(options).toMatchObject({ method: 'GET', redirect: 'error' });
    expect(options.headers).toMatchObject({
      Accept: 'application/json',
      'X-Plex-Token': config.token,
      'X-Plex-Client-Identifier': 'plex-request-bot',
    });
  });

  it('blocks library reads when the machine identifier differs', async () => {
    const fetcher = jest.fn().mockResolvedValue(json({ machineIdentifier: 'other-machine' }));
    const client = buildClient(fetcher);

    await expect(client.sectionItems('1')).rejects.toMatchObject({ reason: 'server-mismatch' });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('validates configured section IDs and types', async () => {
    const fetcher = jest
      .fn()
      .mockResolvedValueOnce(json({ machineIdentifier: 'matflix-machine' }))
      .mockResolvedValueOnce(
        json({
          Directory: [
            { key: '1', title: 'Film', type: 'movie' },
            { key: '2', title: 'Serie', type: 'show' },
          ],
        })
      );

    await expect(buildClient(fetcher).validateSections()).resolves.toBeInstanceOf(Map);
  });

  it('rejects a missing or incorrectly typed authorized section', async () => {
    const fetcher = jest
      .fn()
      .mockResolvedValueOnce(json({ machineIdentifier: 'matflix-machine' }))
      .mockResolvedValueOnce(json({ Directory: [{ key: '1', type: 'show' }] }));

    await expect(buildClient(fetcher).validateSections()).rejects.toMatchObject({
      reason: 'invalid-library',
    });
  });

  it('paginates from offset, size and totalSize', async () => {
    const fetcher = jest
      .fn()
      .mockResolvedValueOnce(json({ machineIdentifier: 'matflix-machine' }))
      .mockResolvedValueOnce(
        json({ offset: 0, size: 1, totalSize: 2, Metadata: [{ ratingKey: 'a' }] })
      )
      .mockResolvedValueOnce(
        json({ offset: 1, size: 1, totalSize: 2, Metadata: [{ ratingKey: 'b' }] })
      );
    const client = buildClient(fetcher);

    await expect(client.sectionItems('1')).resolves.toHaveLength(2);
    expect(String(fetcher.mock.calls[2][0])).toContain('X-Plex-Container-Start=1');
  });

  it('searches a single authorized section by title with GUIDs and pagination', async () => {
    const fetcher = jest
      .fn()
      .mockResolvedValueOnce(json({ machineIdentifier: 'matflix-machine' }))
      .mockResolvedValueOnce(
        json({ offset: 0, size: 1, totalSize: 2, Metadata: [{ ratingKey: 'avatar-1' }] })
      )
      .mockResolvedValueOnce(
        json({ offset: 1, size: 1, totalSize: 2, Metadata: [{ ratingKey: 'avatar-2' }] })
      );
    const client = buildClient(fetcher);

    await expect(client.searchSection('1', 'Avatar')).resolves.toHaveLength(2);

    const firstSearchUrl = String(fetcher.mock.calls[1][0]);
    expect(firstSearchUrl).toContain('/library/sections/1/all');
    expect(firstSearchUrl).toContain('title=Avatar');
    expect(firstSearchUrl).toContain('includeGuids=1');
    expect(String(fetcher.mock.calls[2][0])).toContain('X-Plex-Container-Start=1');
  });
});

it('performs a fresh root probe after a cached verification', async () => {
  const fetcher = jest
    .fn()
    .mockImplementation(async () => json({ machineIdentifier: 'matflix-machine' }));
  const client = buildClient(fetcher);

  await client.verifyServer();
  await client.verifyServer();
  await client.probeServer();

  expect(fetcher).toHaveBeenCalledTimes(2);
  expect(fetcher.mock.calls.map(([url]) => new URL(String(url)).pathname)).toEqual(['/', '/']);
});

describe('PlexClient failures and episode pagination', () => {
  it.each([
    [new Response('nope', { status: 401 }), 'http'],
    [new Response('{', { status: 200 }), 'invalid-response'],
  ])('returns sanitized errors for bad HTTP or JSON', async (response, reason) => {
    const client = buildClient(jest.fn().mockResolvedValue(response));
    let caught: unknown;
    try {
      await client.verifyServer();
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(PlexClientError);
    expect(caught).toMatchObject({ reason });
    expect(String(caught)).not.toContain(config.token);
  });

  it('classifies timeouts without leaking request details', async () => {
    const timeout = new DOMException('timed out with top-secret-token', 'TimeoutError');
    const client = buildClient(jest.fn().mockRejectedValue(timeout));
    await expect(client.verifyServer()).rejects.toMatchObject({ reason: 'timeout' });
    await expect(client.verifyServer()).rejects.not.toThrow(config.token);
  });

  it('propagates an external abort signal to the fetch', async () => {
    const fetcher = jest.fn(pendingUntilAborted);
    const controller = new AbortController();
    const pending = buildClient(fetcher).verifyServer(controller.signal);

    controller.abort(new DOMException('deadline', 'TimeoutError'));

    await expect(pending).rejects.toMatchObject({ reason: 'timeout' });
  });
});

describe('PlexClient dynamic endpoints and episode pagination', () => {
  it('invalidates a stale endpoint, resolves once and verifies the replacement', async () => {
    const stale = { baseUrl: 'https://stale.hash.plex.direct:32400', origin: 'direct' as const };
    const fresh = { baseUrl: 'https://fresh.hash.plex.direct:32400', origin: 'direct' as const };
    let current = stale;
    const resolver: PlexEndpointResolver = {
      resolve: jest.fn(async () => current),
      invalidate: jest.fn(() => {
        current = fresh;
      }),
    };
    const fetcher = jest
      .fn()
      .mockRejectedValueOnce(new TypeError('stale address'))
      .mockResolvedValueOnce(json({ machineIdentifier: 'matflix-machine' }))
      .mockResolvedValueOnce(
        json({
          Directory: [
            { key: '1', type: 'movie' },
            { key: '2', type: 'show' },
          ],
        })
      );
    const client = new PlexClient(config, fetcher, { timeoutMs: 5_000, resolver });

    await expect(client.validateSections()).resolves.toBeInstanceOf(Map);
    expect(resolver.invalidate).toHaveBeenCalledTimes(1);
    expect(String(fetcher.mock.calls[1][0])).toContain('fresh.hash.plex.direct');
    expect(fetcher).toHaveBeenCalledTimes(3);
  });

  it('does not rotate endpoints after a machine mismatch', async () => {
    const endpoint = {
      baseUrl: 'https://direct.hash.plex.direct:32400',
      origin: 'direct' as const,
    };
    const resolver: PlexEndpointResolver = {
      resolve: jest.fn(async () => endpoint),
      invalidate: jest.fn(),
    };
    const client = new PlexClient(
      config,
      jest.fn().mockResolvedValue(json({ machineIdentifier: 'other' })),
      { timeoutMs: 5_000, resolver }
    );

    await expect(client.verifyServer()).rejects.toMatchObject({ reason: 'server-mismatch' });
    expect(resolver.invalidate).not.toHaveBeenCalled();
  });

  it('paginates an episode list beyond twenty records', async () => {
    const first = Array.from({ length: 20 }, (_, index) => ({ parentIndex: 1, index: index + 1 }));
    const fetcher = jest
      .fn()
      .mockResolvedValueOnce(json({ machineIdentifier: 'matflix-machine' }))
      .mockResolvedValueOnce(json({ offset: 0, size: 20, totalSize: 21, Metadata: first }))
      .mockResolvedValueOnce(
        json({ offset: 20, size: 1, totalSize: 21, Metadata: [{ parentIndex: 1, index: 21 }] })
      );
    await expect(buildClient(fetcher).episodes('show-key')).resolves.toHaveLength(21);
  });
});

describe('PlexClient endpoint HTTP recovery', () => {
  it('invalidates and retries once after a server-side HTTP failure', async () => {
    const endpoint = {
      baseUrl: 'https://direct.hash.plex.direct:32400',
      origin: 'direct' as const,
    };
    const resolver: PlexEndpointResolver = {
      resolve: jest.fn(async () => endpoint),
      invalidate: jest.fn(),
    };
    const fetcher = jest
      .fn()
      .mockResolvedValueOnce(new Response('unavailable', { status: 503 }))
      .mockResolvedValueOnce(json({ machineIdentifier: 'matflix-machine' }));

    await expect(
      new PlexClient(config, fetcher, { timeoutMs: 5_000, resolver }).verifyServer()
    ).resolves.toBe(undefined);
    expect(resolver.invalidate).toHaveBeenCalledTimes(1);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('recovers a fresh status probe through one endpoint rediscovery', async () => {
    const first = {
      baseUrl: 'https://stale.hash.plex.direct:32400',
      origin: 'direct' as const,
    };
    const second = {
      baseUrl: 'https://fresh.hash.plex.direct:32400',
      origin: 'direct' as const,
    };
    const resolver: PlexEndpointResolver = {
      resolve: jest.fn().mockResolvedValueOnce(first).mockResolvedValueOnce(second),
      invalidate: jest.fn(),
    };
    const fetcher = jest
      .fn()
      .mockResolvedValueOnce(new Response('unavailable', { status: 503 }))
      .mockResolvedValueOnce(json({ machineIdentifier: 'matflix-machine' }));

    await expect(
      new PlexClient(config, fetcher, { timeoutMs: 5_000, resolver }).probeServer()
    ).resolves.toBe(undefined);

    expect(resolver.invalidate).toHaveBeenCalledWith(first, 'http');
    expect(fetcher.mock.calls.map(([url]) => new URL(String(url)).origin)).toEqual([
      first.baseUrl,
      second.baseUrl,
    ]);
  });
});

it('refuses an answer too large to fit in memory', async () => {
  let sent = 0;
  const endless = () =>
    new Response(
      new ReadableStream({
        pull(controller) {
          sent += 1;
          controller.enqueue(new Uint8Array(1024 * 1024).fill(32));
        },
      })
    );
  const client = buildClient(jest.fn().mockImplementation(async () => endless()));
  await expect(client.verifyServer()).rejects.toMatchObject({ reason: 'invalid-response' });
  expect(sent).toBeLessThan(12);
});
