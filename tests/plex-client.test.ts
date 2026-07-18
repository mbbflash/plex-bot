import type { PlexEnvironment } from '../src/config/environment';
import { PlexClient } from '../src/infrastructure/plex-client';
import { PlexClientError } from '../src/infrastructure/plex-client-error';

const config: PlexEnvironment = {
  baseUrl: 'https://direct.plex.test:32400',
  token: 'top-secret-token',
  machineId: 'matflix-machine',
  movieLibraryIds: ['1'],
  showLibraryIds: ['2'],
};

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
  return new Promise((_resolve, reject) => {
    signal?.addEventListener('abort', () => reject(signal.reason), { once: true });
  });
};

describe('PlexClient', () => {
  it('uses only the configured server, secret header, JSON accept and no redirects', async () => {
    const fetcher = jest.fn().mockResolvedValue(json({ machineIdentifier: 'matflix-machine' }));
    const client = new PlexClient(config, fetcher);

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
    const client = new PlexClient(config, fetcher);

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

    await expect(new PlexClient(config, fetcher).validateSections()).resolves.toBeInstanceOf(Map);
  });

  it('rejects a missing or incorrectly typed authorized section', async () => {
    const fetcher = jest
      .fn()
      .mockResolvedValueOnce(json({ machineIdentifier: 'matflix-machine' }))
      .mockResolvedValueOnce(json({ Directory: [{ key: '1', type: 'show' }] }));

    await expect(new PlexClient(config, fetcher).validateSections()).rejects.toMatchObject({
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
    const client = new PlexClient(config, fetcher);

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
    const client = new PlexClient(config, fetcher);

    await expect(client.searchSection('1', 'Avatar')).resolves.toHaveLength(2);

    const firstSearchUrl = String(fetcher.mock.calls[1][0]);
    expect(firstSearchUrl).toContain('/library/sections/1/all');
    expect(firstSearchUrl).toContain('title=Avatar');
    expect(firstSearchUrl).toContain('includeGuids=1');
    expect(String(fetcher.mock.calls[2][0])).toContain('X-Plex-Container-Start=1');
  });
});

describe('PlexClient failures and episode pagination', () => {
  it.each([
    [new Response('nope', { status: 401 }), 'http'],
    [new Response('{', { status: 200 }), 'invalid-response'],
  ])('returns sanitized errors for bad HTTP or JSON', async (response, reason) => {
    const client = new PlexClient(config, jest.fn().mockResolvedValue(response));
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
    const client = new PlexClient(config, jest.fn().mockRejectedValue(timeout));
    await expect(client.verifyServer()).rejects.toMatchObject({ reason: 'timeout' });
    await expect(client.verifyServer()).rejects.not.toThrow(config.token);
  });

  it('propagates an external abort signal to the fetch', async () => {
    const fetcher = jest.fn(pendingUntilAborted);
    const controller = new AbortController();
    const pending = new PlexClient(config, fetcher).verifyServer(controller.signal);

    controller.abort(new DOMException('deadline', 'TimeoutError'));

    await expect(pending).rejects.toMatchObject({ reason: 'timeout' });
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
    await expect(new PlexClient(config, fetcher).episodes('show-key')).resolves.toHaveLength(21);
  });
});
