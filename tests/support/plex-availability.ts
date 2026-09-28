import type { PlexEnvironment } from '../../src/config/environment';
import { CachedPlexAvailability } from '../../src/infrastructure/plex-availability';
import type { CachedPlexAvailabilityOptions } from '../../src/infrastructure/plex-availability-policy';
import type { PlexClient } from '../../src/infrastructure/plex-client';

export const config: PlexEnvironment = {
  baseUrl: 'https://plex.test',
  token: 'secret',
  discoveryToken: 'discovery-secret',
  allowRelay: false,
  machineId: 'machine',
  movieLibraryIds: ['1', '2'],
  showLibraryIds: ['3'],
};

export const fakeClient = () => ({
  verifyServer: jest.fn().mockResolvedValue(undefined),
  validateSections: jest.fn().mockResolvedValue(
    new Map([
      ['1', { key: '1', title: 'Film A', type: 'movie' }],
      ['2', { key: '2', title: 'Film B', type: 'movie' }],
      ['3', { key: '3', title: 'Serie', type: 'show' }],
    ])
  ),
  sectionItems: jest
    .fn()
    .mockImplementation(async (id: string) =>
      id === '3'
        ? [{ ratingKey: 'show', Guid: [{ id: 'imdb://tt7654321' }] }]
        : [{ ratingKey: `movie-${id}`, addedAt: 1_700_000_000, Guid: [{ id: 'imdb://tt1234567' }] }]
    ),
  searchSection: jest.fn().mockResolvedValue([]),
  episodes: jest.fn().mockResolvedValue([
    { parentIndex: 1, index: 2, addedAt: 1_800_000_000 },
    { parentIndex: 3, index: 104, addedAt: 1_700_000_000 },
    { parentIndex: 0, index: 1 },
  ]),
});

export const buildAvailability = (
  client: ReturnType<typeof fakeClient>,
  options: Omit<CachedPlexAvailabilityOptions, 'ttlMs'> = {}
) =>
  new CachedPlexAvailability(config, client as unknown as PlexClient, {
    ttlMs: 10 * 60 * 1_000,
    log: jest.fn(),
    logRefresh: jest.fn(),
    ...options,
  });

/** Promessa che si risolve o rigetta dall'esterno, per controllare i tempi di Plex nei test. */
export const gate = () => {
  let open!: () => void;
  let fail!: (error: unknown) => void;
  const promise = new Promise<void>((resolve, reject) => {
    open = resolve;
    fail = reject;
  });
  return { promise, open, fail };
};

export const hangUntilAborted = (signal?: AbortSignal) =>
  new Promise((_resolve, reject) => {
    signal?.addEventListener('abort', () => reject(signal.reason), { once: true });
  });

export const settle = () => new Promise((resolve) => setImmediate(resolve));
