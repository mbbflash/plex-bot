import {
  CachedTmdbMetadataProvider,
  disabledLocalizedMetadataProvider,
  normalizeTmdbMetadata,
} from '../src/infrastructure/tmdb-metadata';
import type { TmdbFindClient } from '../src/infrastructure/tmdb-client';

const acquiredAt = '2026-07-18T12:00:00.000Z';

describe('TMDB normalization', () => {
  it('normalizes a localized movie title and valid release year', () => {
    expect(
      normalizeTmdbMetadata(
        {
          movie_results: [
            {
              title: 'La città incantata',
              original_title: 'Sen to Chihiro no kamikakushi',
              release_date: '2001-07-20',
            },
          ],
        },
        'movie',
        acquiredAt
      )
    ).toEqual({
      status: 'available',
      title: 'La città incantata',
      year: 2001,
      contentType: 'movie',
      acquiredAt,
    });
  });

  it('normalizes a localized series separately from movie results', () => {
    expect(
      normalizeTmdbMetadata(
        {
          movie_results: [{ title: 'Wrong type', release_date: '1999-01-01' }],
          tv_results: [
            {
              name: 'Il Trono di Spade',
              original_name: 'Game of Thrones',
              first_air_date: '2011-04-17',
            },
          ],
        },
        'series',
        acquiredAt
      )
    ).toEqual(
      expect.objectContaining({ title: 'Il Trono di Spade', year: 2011, contentType: 'series' })
    );
  });

  it('uses the original title and omits a missing or invalid year', () => {
    expect(
      normalizeTmdbMetadata(
        {
          movie_results: [
            { title: '  ', original_title: 'Original title', release_date: '2024-99-99' },
          ],
        },
        'movie',
        acquiredAt
      )
    ).toEqual({
      status: 'available',
      title: 'Original title',
      year: undefined,
      contentType: 'movie',
      acquiredAt,
    });
  });

  it.each([
    [{ tv_results: [{ name: 'Wrong type' }] }, 'movie' as const],
    [{ movie_results: [{ title: '', original_title: '' }] }, 'movie' as const],
    [{ movie_results: 'not-an-array' }, 'movie' as const],
  ])('returns unavailable for mismatch or incomplete payload %#', (payload, type) => {
    expect(normalizeTmdbMetadata(payload, type, acquiredAt)).toEqual({ status: 'unavailable' });
  });
});

describe('cached TMDB metadata provider', () => {
  const payload = {
    movie_results: [{ title: 'Matrix', original_title: 'The Matrix', release_date: '1999-03-30' }],
  };

  it('shares concurrent lookups and caches only within the configured freshness period', async () => {
    let now = Date.parse(acquiredAt);
    const client: jest.Mocked<TmdbFindClient> = {
      findByImdbId: jest.fn().mockResolvedValue(payload),
    };
    const provider = new CachedTmdbMetadataProvider(client, 1_000, () => now);

    const [first, second] = await Promise.all([
      provider.find('tt0133093', 'movie'),
      provider.find('tt0133093', 'movie'),
    ]);
    expect(first).toEqual(second);
    expect(client.findByImdbId).toHaveBeenCalledTimes(1);

    now += 999;
    await provider.find('tt0133093', 'movie');
    expect(client.findByImdbId).toHaveBeenCalledTimes(1);

    now += 2;
    await provider.find('tt0133093', 'movie');
    expect(client.findByImdbId).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['timeout', new DOMException('timed out', 'TimeoutError')],
    ['HTTP', new Error('HTTP with a secret')],
    ['invalid JSON', new SyntaxError('invalid JSON')],
  ])('converts %s failures into unavailable metadata', async (_label, failure) => {
    const client: jest.Mocked<TmdbFindClient> = {
      findByImdbId: jest.fn().mockRejectedValue(failure),
    };
    const provider = new CachedTmdbMetadataProvider(client);

    await expect(provider.find('tt0133093', 'movie')).resolves.toEqual({ status: 'unavailable' });
  });

  it('does not cache unavailable results and rejects invalid IMDb values safely', async () => {
    const client: jest.Mocked<TmdbFindClient> = {
      findByImdbId: jest.fn().mockResolvedValue({ movie_results: [] }),
    };
    const provider = new CachedTmdbMetadataProvider(client);

    await provider.find('tt0133093', 'movie');
    await provider.find('tt0133093', 'movie');
    await expect(provider.find('invalid', 'movie')).resolves.toEqual({ status: 'unavailable' });

    expect(client.findByImdbId).toHaveBeenCalledTimes(2);
  });

  it('provides a disabled development adapter without a token', async () => {
    await expect(disabledLocalizedMetadataProvider.find('tt0133093', 'movie')).resolves.toEqual({
      status: 'unavailable',
    });
  });
});
