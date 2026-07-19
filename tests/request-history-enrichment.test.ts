import type { LocalizedMetadataProvider } from '../src/domain/content-metadata';
import type { RequestRecord } from '../src/domain/request';
import { enrichVisibleRequestPage } from '../src/bot/request-history-enrichment';
import type { RequestStore } from '../src/infrastructure/sheet-request-store';

const store = (): jest.Mocked<RequestStore> => ({
  getRow: jest.fn().mockResolvedValue(false),
  getRowsByUser: jest.fn().mockResolvedValue([]),
  saveRequest: jest.fn().mockResolvedValue(undefined),
  updateRequest: jest.fn().mockResolvedValue(undefined),
  updateMetadata: jest.fn().mockResolvedValue(undefined),
  addUser: jest.fn().mockResolvedValue(undefined),
});

const row = (index: number, update: Partial<RequestRecord> = {}): RequestRecord => ({
  id: `imdb.com/title/tt000000${index}`,
  madeby: 'alice',
  users: '7',
  timestamp: `2026-07-${String(index).padStart(2, '0')}T12:00:00.000Z`,
  ...update,
});

describe('visible request history enrichment limits', () => {
  it('enriches and persists no more than the five visible rows concurrently', async () => {
    const requestStore = store();
    const metadata: jest.Mocked<LocalizedMetadataProvider> = {
      find: jest.fn().mockImplementation(async (_id, type) => ({
        status: 'available',
        title: `Titolo ${type}`,
        year: 2026,
        contentType: type,
        acquiredAt: '2026-07-18T12:00:00.000Z',
      })),
    };

    const result = await enrichVisibleRequestPage(
      Array.from({ length: 6 }, (_, index) => row(index + 1, { content_type: 'movie' })),
      { metadata, store: requestStore }
    );

    expect(result).toHaveLength(5);
    expect(metadata.find).toHaveBeenCalledTimes(5);
    expect(requestStore.updateMetadata).toHaveBeenCalledTimes(5);
  });

  it('reuses fresh metadata without a lookup', async () => {
    const requestStore = store();
    const metadata: jest.Mocked<LocalizedMetadataProvider> = {
      find: jest.fn(),
    };
    const enriched = row(1, {
      title: 'Matrix',
      year: '1999',
      content_type: 'movie',
      metadata_updated_at: '2026-07-18T11:00:00.000Z',
      metadata_source: 'imdb',
    });

    await expect(
      enrichVisibleRequestPage([enriched], {
        metadata,
        store: requestStore,
      })
    ).resolves.toEqual([enriched]);
    expect(metadata.find).not.toHaveBeenCalled();
  });
});

describe('visible request history enrichment', () => {
  it('replaces legacy metadata when IMDb enrichment succeeds', async () => {
    const requestStore = store();
    const metadata: jest.Mocked<LocalizedMetadataProvider> = {
      find: jest.fn().mockResolvedValue({
        status: 'available',
        title: 'IMDb title',
        year: 1999,
        contentType: 'movie',
        acquiredAt: '2026-07-18T12:00:00.000Z',
      }),
    };
    const legacy = row(1, {
      title: 'Legacy title',
      year: '1999',
      content_type: 'movie',
      metadata_updated_at: '2026-07-16T12:00:00.000Z',
    });

    const [result] = await enrichVisibleRequestPage([legacy], {
      metadata,
      store: requestStore,
    });

    expect(result).toEqual(
      expect.objectContaining({ title: 'IMDb title', year: '1999', metadata_source: 'imdb' })
    );
    expect(requestStore.updateMetadata).toHaveBeenCalled();
  });

  it('discovers the type of a legacy row and targets that exact historical record', async () => {
    const requestStore = store();
    const metadata: jest.Mocked<LocalizedMetadataProvider> = {
      find: jest.fn().mockImplementation(async (_id, type) =>
        type === 'movie'
          ? { status: 'unavailable' }
          : {
              status: 'available',
              title: 'Dark',
              year: 2017,
              contentType: 'series',
              acquiredAt: '2026-07-18T12:00:00.000Z',
            }
      ),
    };
    const legacyClosed = row(1, { status: 'completata' });

    const [result] = await enrichVisibleRequestPage([legacyClosed], {
      metadata,
      store: requestStore,
    });

    expect(metadata.find).toHaveBeenNthCalledWith(1, legacyClosed.id, 'movie');
    expect(metadata.find).toHaveBeenNthCalledWith(2, legacyClosed.id, 'series');
    expect(requestStore.updateMetadata).toHaveBeenCalledWith(
      legacyClosed,
      expect.objectContaining({ title: 'Dark', content_type: 'series' })
    );
    expect(result.title).toBe('Dark');
  });
});
