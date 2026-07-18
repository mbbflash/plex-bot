import { TmdbClient, TmdbClientError } from '../src/infrastructure/tmdb-client';

const jsonResponse = (body: unknown, ok = true): Response =>
  ({ ok, json: jest.fn().mockResolvedValue(body) }) as unknown as Response;

describe('TMDB client', () => {
  it('uses the fixed TMDB host, localized query, Bearer header, timeout and no redirects', async () => {
    const fetcher = jest.fn().mockResolvedValue(jsonResponse({ movie_results: [] }));
    const client = new TmdbClient(
      { apiToken: 'tmdb-super-secret' },
      fetcher as unknown as typeof fetch,
      1_234
    );

    await client.findByImdbId('tt33764258');

    const [url, options] = fetcher.mock.calls[0] as [URL, RequestInit];
    expect(url.origin).toBe('https://api.themoviedb.org');
    expect(url.pathname).toBe('/3/find/tt33764258');
    expect(url.searchParams.get('external_source')).toBe('imdb_id');
    expect(url.searchParams.get('language')).toBe('it-IT');
    expect(url.toString()).not.toContain('tmdb-super-secret');
    expect(options).toEqual(
      expect.objectContaining({
        method: 'GET',
        redirect: 'error',
        headers: {
          Accept: 'application/json',
          Authorization: 'Bearer tmdb-super-secret',
        },
        signal: expect.any(AbortSignal),
      })
    );
  });

  it.each([
    ['HTTP errors', jest.fn().mockResolvedValue(jsonResponse({}, false))],
    [
      'invalid JSON',
      jest.fn().mockResolvedValue({ ok: true, json: jest.fn().mockRejectedValue({}) }),
    ],
    ['timeouts', jest.fn().mockRejectedValue(new DOMException('timed out', 'TimeoutError'))],
  ])('returns a sanitized client error for %s', async (_label, fetcher) => {
    const client = new TmdbClient(
      { apiToken: 'tmdb-super-secret' },
      fetcher as unknown as typeof fetch
    );

    const error = await client.findByImdbId('tt33764258').catch((reason: unknown) => reason);

    expect(error).toBeInstanceOf(TmdbClientError);
    expect(String(error)).not.toContain('tmdb-super-secret');
    expect(String(error)).not.toContain('api.themoviedb.org');
  });
});
