import type { PlexEnvironment } from '../src/config/environment';
import { PlexClientError } from '../src/infrastructure/plex-client-error';
import { CachedPlexEndpointResolver } from '../src/infrastructure/plex-endpoint-resolver';
import { PlexResourceClient, PlexResourceSource } from '../src/infrastructure/plex-resource-client';

const config = (overrides: Partial<PlexEnvironment> = {}): PlexEnvironment => ({
  token: 'server-secret',
  discoveryToken: 'discovery-secret',
  allowRelay: false,
  machineId: 'matflix-machine',
  movieLibraryIds: ['1'],
  showLibraryIds: ['2'],
  ...overrides,
});

const connection = (uri: string, relay = '0', local = '0') => ({
  uri,
  protocol: uri.startsWith('https:') ? 'https' : 'http',
  relay,
  local,
});

const resources = (...connections: ReturnType<typeof connection>[]): PlexResourceSource => ({
  connections: jest.fn().mockResolvedValue(connections),
});

const xml = (devices: string) => `<?xml version="1.0"?><MediaContainer>${devices}</MediaContainer>`;
const device = (id: string, connections: string) =>
  `<Device clientIdentifier="${id}" provides="server">${connections}</Device>`;

describe('PlexResourceClient', () => {
  const direct =
    '<Connection protocol="https" uri="https://1-2-3-4.hash.plex.direct:32400" local="0" relay="0"/>';

  it('authenticates by header and returns only the configured server connections', async () => {
    const fetcher = jest
      .fn()
      .mockResolvedValue(
        new Response(xml(device('other', direct) + device('matflix-machine', direct)))
      );
    const client = new PlexResourceClient('discovery-secret', fetcher);

    await expect(client.connections('matflix-machine')).resolves.toHaveLength(1);
    const [url, options] = fetcher.mock.calls[0] as [string, RequestInit];
    expect(url).not.toContain('discovery-secret');
    expect(options.headers).toMatchObject({ 'X-Plex-Token': 'discovery-secret' });
  });

  it.each([
    xml(''),
    xml(device('matflix-machine', direct) + device('matflix-machine', direct)),
    '<MediaContainer>',
    '<!DOCTYPE foo [<!ENTITY xxe SYSTEM "file:///secret">]><MediaContainer/>',
  ])('rejects missing, duplicate, malformed or entity-bearing resources', async (body) => {
    const client = new PlexResourceClient(
      'discovery-secret',
      jest.fn().mockResolvedValue(new Response(body))
    );

    await expect(client.connections('matflix-machine')).rejects.toMatchObject({
      reason: 'invalid-response',
    });
  });

  it('sanitizes transport failures', async () => {
    const client = new PlexResourceClient(
      'discovery-secret',
      jest.fn().mockRejectedValue(new Error('failed at secret-host'))
    );

    await expect(client.connections('matflix-machine')).rejects.toEqual(
      new PlexClientError('network')
    );
  });

  it('normalizes a rejected Resources token without exposing it', async () => {
    const client = new PlexResourceClient(
      'discovery-secret',
      jest.fn().mockResolvedValue(new Response('unauthorized', { status: 401 }))
    );

    await expect(client.connections('matflix-machine')).rejects.toMatchObject({ reason: 'http' });
    await expect(client.connections('matflix-machine')).rejects.not.toThrow('discovery-secret');
  });
});

describe('CachedPlexEndpointResolver selection', () => {
  it('prefers a remote direct Plex host and rejects unsafe or local candidates', async () => {
    const source = resources(
      connection('https://local.hash.plex.direct:32400', '0', '1'),
      connection('http://1-2-3-4.hash.plex.direct:32400'),
      connection('https://evil.example:32400'),
      connection('https://relay.hash.plex.direct:32400', '1'),
      connection('https://direct.hash.plex.direct:32400')
    );

    await expect(new CachedPlexEndpointResolver(config(), source).resolve()).resolves.toEqual({
      baseUrl: 'https://direct.hash.plex.direct:32400',
      origin: 'direct',
    });
  });

  it('uses relay only when enabled and otherwise uses the static fallback', async () => {
    const source = resources(connection('https://relay.hash.plex.direct:443', '1'));
    const fallback = new CachedPlexEndpointResolver(
      config({ baseUrl: 'https://fallback.example:32400' }),
      source
    );
    const relay = new CachedPlexEndpointResolver(config({ allowRelay: true }), source);

    await expect(fallback.resolve()).resolves.toMatchObject({ origin: 'static' });
    await expect(relay.resolve()).resolves.toMatchObject({ origin: 'relay' });
  });

  it('falls back on Resources failure and fails safely without a fallback', async () => {
    const source: PlexResourceSource = {
      connections: jest.fn().mockRejectedValue(new PlexClientError('timeout')),
    };

    await expect(
      new CachedPlexEndpointResolver(
        config({ baseUrl: 'https://fallback.example' }),
        source
      ).resolve()
    ).resolves.toMatchObject({ origin: 'static' });
    await expect(new CachedPlexEndpointResolver(config(), source).resolve()).rejects.toMatchObject({
      reason: 'timeout',
    });
  });
});

describe('CachedPlexEndpointResolver cache and diagnostics', () => {
  it('coalesces concurrent discovery, caches it and refreshes after invalidation', async () => {
    const source = resources(connection('https://direct.hash.plex.direct:32400'));
    const log = jest.fn();
    const resolver = new CachedPlexEndpointResolver(config(), source, { log });

    const [first, second] = await Promise.all([resolver.resolve(), resolver.resolve()]);
    await resolver.resolve();
    expect(first).toEqual(second);
    expect(source.connections).toHaveBeenCalledTimes(1);

    resolver.invalidate(first, 'network');
    await resolver.resolve();
    expect(source.connections).toHaveBeenCalledTimes(2);
    expect(log).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'invalidated', origin: 'direct', reason: 'network' })
    );
    expect(JSON.stringify(log.mock.calls)).not.toContain('direct.hash.plex.direct');
    expect(JSON.stringify(log.mock.calls)).not.toContain(config().discoveryToken);
  });

  it('expires a cached endpoint after five minutes', async () => {
    let now = 0;
    const source = resources(connection('https://direct.hash.plex.direct:32400'));
    const resolver = new CachedPlexEndpointResolver(config(), source, { now: () => now });

    await resolver.resolve();
    now = 300_001;
    await resolver.resolve();

    expect(source.connections).toHaveBeenCalledTimes(2);
  });
});
