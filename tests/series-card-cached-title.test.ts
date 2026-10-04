import { createCallbackQueryHandler } from '../src/bot/handlers/callback-query-handler';
import type { LocalizedMetadataProvider } from '../src/domain/content-metadata';
import type { PlexAvailability } from '../src/domain/plex-availability';
import {
  buildApi,
  seasonToken,
  buildStore,
  library,
  LOG_CHANNEL,
  plexWith,
  query,
  range,
} from './support/present-series';

const IMDB = 'tt1234567';

const metadataWith = (title?: string): jest.Mocked<LocalizedMetadataProvider> => ({
  find: jest.fn().mockResolvedValue({ status: 'unavailable' }),
  cached: jest
    .fn()
    .mockReturnValue(
      title
        ? { status: 'available', title, contentType: 'series', acquiredAt: '2026-09-29' }
        : undefined
    ),
});

const handlerWithMetadata = (
  plex: PlexAvailability,
  metadata: LocalizedMetadataProvider,
  store = buildStore()
) =>
  createCallbackQueryHandler({
    api: buildApi().api,
    store,
    logChannel: LOG_CHANNEL,
    plex,
    metadata,
  });

describe('Plex checks with the cached IMDb title', () => {
  it('tries the fast title search from the series card', async () => {
    const plex = plexWith(library('1', { 1: range(1, 7) }));
    const metadata = metadataWith('Lanterns');

    await handlerWithMetadata(plex, metadata)(query(`sc:${IMDB}`));

    expect(plex.find).toHaveBeenCalledWith(IMDB, 'series', { title: 'Lanterns' });
    expect(metadata.cached).toHaveBeenCalledWith(IMDB, 'series');
    expect(metadata.find).not.toHaveBeenCalled();
  });

  it('keeps skipRecent and adds the title to a season confirmation', async () => {
    const plex = plexWith(library('1', { 1: range(1, 7) }));

    const store = buildStore();
    const data = await seasonToken(store, IMDB, 1, {
      status: 'present',
      entries: [library('1', { 1: range(1, 7) })],
    });
    await handlerWithMetadata(plex, metadataWith('Lanterns'), store)(query(data));

    expect(plex.find).toHaveBeenCalledWith(IMDB, 'series', {
      skipRecent: true,
      title: 'Lanterns',
    });
  });

  it('never looks the title up on IMDb when it is not cached', async () => {
    const plex = plexWith(library('1', { 1: range(1, 7) }));
    const metadata = metadataWith();

    await handlerWithMetadata(plex, metadata)(query(`ss:${IMDB}:1`));

    expect(plex.find).toHaveBeenCalledWith(IMDB, 'series', undefined);
    expect(metadata.find).not.toHaveBeenCalled();
  });
});
