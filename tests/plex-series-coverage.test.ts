import { CachedPlexAvailability } from '../src/infrastructure/plex-availability';
import type { PlexClient } from '../src/infrastructure/plex-client';
import { PlexClientError } from '../src/infrastructure/plex-client-error';
import { config, fakeClient } from './support/plex-availability';

const copy = (ratingKey: string) => ({ ratingKey, Guid: [{ id: 'imdb://tt7654321' }] });
const setup = () => {
  const client = fakeClient();
  client.validateSections.mockResolvedValue(
    new Map([
      ['3', { key: '3', title: 'Serie A', type: 'show' }],
      ['4', { key: '4', title: 'Serie B', type: 'show' }],
    ])
  );
  client.sectionItems.mockImplementation(async (id: string) =>
    id === '3' ? [copy('A')] : id === '4' ? [copy('B')] : []
  );
  client.searchSection.mockImplementation(async (id: string) => (id === '3' ? [copy('A')] : []));
  client.episodes.mockImplementation(async (key: string) =>
    (key === 'A' ? [1, 3] : [2]).map((index) => ({ parentIndex: 1, index }))
  );
  const availability = new CachedPlexAvailability(
    { ...config, showLibraryIds: ['3', '4'] },
    client as unknown as PlexClient,
    {
      log: jest.fn(),
      logRefresh: jest.fn(),
      policy: { cooldownMs: 0 },
    }
  );
  return { client, availability };
};

it.each([false, true])(
  'reconciles a differently titled copy when search B fails=%s',
  async (failB) => {
    const { client, availability } = setup();
    if (failB) {
      client.searchSection.mockImplementation(async (id: string) => {
        if (id === '4') {
          throw new PlexClientError('network');
        }
        return [copy('A')];
      });
    }
    const result = await availability.find('tt7654321', 'series', { title: 'Title A' });
    expect(result).toMatchObject({
      status: 'present',
      entries: [
        { details: { seasonProgress: [{ episodes: [1, 3] }] } },
        { details: { seasonProgress: [{ episodes: [2] }] } },
      ],
    });
    expect(client.episodes).toHaveBeenCalledTimes(2);
    expect(await availability.find('tt7654321', 'series', { forceRefresh: true })).toEqual(result);
  }
);

it.each(['inventory', 'episodes'] as const)(
  'does not cache partial coverage after %s fails',
  async (failure) => {
    const { client, availability } = setup();
    if (failure === 'inventory') {
      client.sectionItems.mockRejectedValueOnce(new PlexClientError('network'));
    } else {
      client.episodes.mockRejectedValueOnce(new PlexClientError('network'));
    }
    expect(await availability.find('tt7654321', 'series', { title: 'Title' })).toEqual({
      status: 'unknown',
      reason: 'network',
    });
    expect(await availability.find('tt7654321', 'series', { title: 'Title' })).toMatchObject({
      status: 'present',
      entries: expect.any(Array),
    });
  }
);

it('includes a new quick copy and deduplicates copies already in inventory', async () => {
  const { client, availability } = setup();
  client.searchSection.mockResolvedValue([copy('A'), copy('new'), copy('A')]);
  await availability.find('tt7654321', 'series', { title: 'Title' });
  expect(client.episodes.mock.calls.map(([key]) => key).toSorted()).toEqual([
    'A',
    'A',
    'B',
    'new',
    'new',
  ]);
  // Same ratingKey in different libraries is a distinct authorized copy.
});

it('rereads every episode copy with skipRecent, and forceRefresh renews inventory despite quick matches', async () => {
  const { client, availability } = setup();
  await availability.find('tt7654321', 'series', { title: 'Title' });
  const loads = client.sectionItems.mock.calls.length;
  await availability.find('tt7654321', 'series', { title: 'Title', skipRecent: true });
  expect(client.sectionItems).toHaveBeenCalledTimes(loads);
  expect(client.episodes).toHaveBeenCalledTimes(4);
  await availability.find('tt7654321', 'series', { title: 'Title', forceRefresh: true });
  expect(client.sectionItems).toHaveBeenCalledTimes(loads * 2);
  expect(client.episodes).toHaveBeenCalledTimes(6);
});
