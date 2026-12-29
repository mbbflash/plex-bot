import { savedInventory } from '../src/cloudflare/saved-inventory';
import type { PlexEnvironment } from '../src/config/environment';
import { localDatabase } from '../src/infrastructure/local-database';
import { PlexClient } from '../src/infrastructure/plex-client';
import { LivePlexServerStatus } from '../src/infrastructure/plex-server-status';

const config: PlexEnvironment = {
  token: 'server-secret',
  discoveryToken: 'discovery-secret',
  allowRelay: false,
  machineId: 'plex-machine',
  movieLibraryIds: ['1'],
  showLibraryIds: ['2'],
};
const home = 'https://1-2-3-4.hash.plex.direct:32400';
const timeout = async () => {
  throw new DOMException('too slow', 'TimeoutError');
};
const plexTv = async () =>
  new Response(
    `<MediaContainer><Device clientIdentifier="plex-machine" provides="server"><Connection protocol="https" uri="${home}" local="0" relay="0"/></Device></MediaContainer>`
  );
const server = async () =>
  Response.json({ MediaContainer: { machineIdentifier: config.machineId } });

let storage: ReturnType<typeof savedInventory>;
let logs: jest.SpyInstance;
beforeEach(() => {
  storage = savedInventory(localDatabase(), 'plex-address');
  logs = jest.spyOn(console, 'info').mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

/** Ogni controllo ha un client nuovo: tra uno e l'altro Cloudflare ferma il processo. */
const check = async (
  answers: { plexTv: () => Promise<Response>; server: () => Promise<Response> },
  settings = config
) => {
  const called: string[] = [];
  const fetcher = jest.fn(async (input: string | URL | Request) => {
    const { origin } = new URL(String(input));
    called.push(origin === home ? 'server' : origin);
    return origin === 'https://plex.tv' ? answers.plexTv() : answers.server();
  });
  const client = new PlexClient(settings, fetcher, { addressStorage: storage });
  return { status: await new LivePlexServerStatus(client).check(), called };
};

it('reaches the server at its last address when plex.tv does not answer', async () => {
  await check({ plexTv, server });
  expect(await check({ plexTv: timeout, server })).toEqual({
    status: 'up',
    called: ['https://plex.tv', 'server'],
  });
  expect(logs).toHaveBeenCalledWith(
    'Plex endpoint',
    expect.objectContaining({ action: 'resolved', origin: 'saved', reason: 'timeout' })
  );
  expect(JSON.stringify(logs.mock.calls)).not.toContain('1-2-3-4');
});

it.each([
  ['plex.tv answers', plexTv],
  ['plex.tv does not answer either', timeout],
])('still reports a server that is really off when %s', async (_case, answer) => {
  await check({ plexTv, server });
  expect(await check({ plexTv: answer, server: timeout })).toEqual({
    status: 'unreachable',
    called: ['https://plex.tv', 'server', 'https://plex.tv', 'server'],
  });
});

it('asks plex.tv a second time when no address is known yet', async () => {
  const answer = jest.fn(plexTv).mockImplementationOnce(timeout);
  expect(await check({ plexTv: answer, server })).toEqual({
    status: 'up',
    called: ['https://plex.tv', 'https://plex.tv', 'server'],
  });
  expect((await check({ plexTv: timeout, server })).status).toBe('up');
});

it('never sends the token to the saved address of another server', async () => {
  await check({ plexTv, server });
  const result = await check({ plexTv: timeout, server }, { ...config, machineId: 'other' });
  expect(result).toEqual({ status: 'unknown', called: ['https://plex.tv', 'https://plex.tv'] });
});

it('ignores a saved address outside Plex', async () => {
  storage.save(JSON.stringify({ machineId: config.machineId, uri: 'https://evil.example' }));
  expect((await check({ plexTv: timeout, server })).called).not.toContain('https://evil.example');
});

it('finds the address even when it cannot be saved', async () => {
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  storage.save = () => {
    throw new Error('quota');
  };
  expect((await check({ plexTv, server })).status).toBe('up');
});

const slowClient = () => new PlexClient(config, jest.fn(timeout));

it('waits two seconds for plex.tv in a check and one in a search', async () => {
  const waits = jest.spyOn(AbortSignal, 'timeout');
  await expect(slowClient().probeServer()).rejects.toMatchObject({ reason: 'timeout' });
  expect(waits.mock.calls).toEqual([[2_000], [2_000]]);
  waits.mockClear();
  await expect(slowClient().verifyServer()).rejects.toMatchObject({ reason: 'timeout' });
  expect(waits.mock.calls).toEqual([[1_000], [1_000]]);
});
