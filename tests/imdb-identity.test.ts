import {
  extractImdbId,
  formatItalianImdbUrl,
  formatLegacyRequestId,
  requireImdbId,
} from '../src/domain/imdb-identity';

describe('IMDb identity', () => {
  it.each([
    ['tt33764258', 'tt33764258'],
    ['imdb.com/title/tt33764258', 'tt33764258'],
    ['https://www.imdb.com/it/title/TT33764258/', 'tt33764258'],
  ])('extracts the canonical id from %s', (value, expected) => {
    expect(extractImdbId(value)).toBe(expected);
  });

  it('keeps the legacy storage key while formatting Italian presentation URLs', () => {
    expect(formatLegacyRequestId('tt33764258')).toBe('imdb.com/title/tt33764258');
    expect(formatItalianImdbUrl('imdb.com/title/tt33764258')).toBe(
      'https://www.imdb.com/it/title/tt33764258/'
    );
  });

  it('rejects values without an IMDb id', () => {
    expect(extractImdbId('not-an-id')).toBeUndefined();
    expect(() => requireImdbId('not-an-id')).toThrow('Invalid IMDb ID');
  });
});
