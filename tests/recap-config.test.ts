import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { coverSvg, writeRecapCovers } from '../scripts/recap-covers';
import { parseRecap } from '../src/config/recap';
import { readLibraryTitles } from '../src/infrastructure/plex-titles';

const channels = { RECAP_CHANNEL_ID: '-1009876543210', TELEGRAM_LOG_CHANNEL_ID: '-1001234567890' };

it('is off without a channel', () => {
  expect(parseRecap({ BOT_STAGE: 'production' })).toBeUndefined();
});

it('refuses every other channel outside production', () => {
  expect(parseRecap({ ...channels, BOT_STAGE: 'production' })?.channel).toBe('-1009876543210');
  expect(() => parseRecap({ ...channels, BOT_STAGE: 'staging' })).toThrow('Outside production');
  expect(() => parseRecap(channels)).toThrow('Outside production');
  const test = { ...channels, RECAP_CHANNEL_ID: '-1001234567890', BOT_STAGE: 'staging' };
  expect(parseRecap(test)?.channel).toBe('-1001234567890');
});

it.each([
  { RECAP_CHANNEL_ID: '1234567890' },
  { RECAP_SINCE: '2026-02-31' },
  { RECAP_SINCE: '28/01/2026' },
  { RECAP_SINCE: '2999-01-01' },
])('explains a wrong value, %p', (values) => {
  expect(() => parseRecap({ ...channels, BOT_STAGE: 'production', ...values })).toThrow('RECAP_');
});

it('draws one cover for each month and one without, with the names from the configuration', async () => {
  const names = { serverName: 'Cine<b>', serverOwner: 'Anna' };
  expect(coverSvg(names, 0)).toContain('NOVITÀ SU CINE&#60;B&#62;');
  expect(coverSvg(names, 0)).toContain('il server Plex di Anna');
  expect(coverSvg({ serverName: '', serverOwner: '' })).toContain('NOVITÀ SU PLEX');
  const folder = mkdtempSync(join(tmpdir(), 'recap-test-'));
  try {
    const config = { ...names, recapChannel: '-1009876543210' };
    const { RECAP_COVERS } = await writeRecapCovers(config, 'https://bot.test', folder);
    expect(new Set(JSON.parse(RECAP_COVERS)).size).toBe(13);
    // Cloudflare ammette 5 KB per valore.
    expect(RECAP_COVERS.length).toBeLessThan(4000);
    expect(readdirSync(folder)).toHaveLength(13);
    expect(await writeRecapCovers({ ...config, recapChannel: '' }, '', folder)).toEqual({});
  } finally {
    rmSync(folder, { recursive: true });
  }
});

it('reads titles, seasons and the anime library from Plex', async () => {
  const client = {
    verifyServer: jest.fn(async () => {}),
    validateSections: jest.fn(
      async () =>
        new Map(
          ['Film', 'Serie', 'Anime', 'Cartoon + Kids', 'Altro'].map((title, index) => [
            `${index + 1}`,
            { key: `${index + 1}`, title, type: 'show' },
          ])
        )
    ),
    sectionItems: jest.fn(async (id: string) => [
      {
        ratingKey: `${id}0`,
        title: `Titolo ${id}`,
        year: 2020,
        addedAt: 7,
        guid: `plex://${id === '1' ? 'movie' : 'show'}/abc${id}`,
        Guid: [{ id: `imdb://tt000000${id}` }],
      },
      { ratingKey: 'x', title: 'file.mkv', guid: 'local://1' },
    ]),
    sectionSeasons: jest.fn(async (id: string) => [
      { parentRatingKey: `${id}0`, index: 0, addedAt: 1 },
      { parentRatingKey: `${id}0`, index: 2, addedAt: 9 },
    ]),
  };
  const config = { movieLibraryIds: ['1', '4'], showLibraryIds: ['2', '3'] };
  const signal = new AbortController().signal;
  const { titles, warnings } = await readLibraryTitles(client, config, signal);
  expect(warnings).toEqual([]);
  expect(titles.map(({ kind }) => kind)).toEqual(['film', 'film', 'series', 'anime']);
  expect(titles[0]).toMatchObject({ keys: ['tt0000001', 'abc1'], addedAt: 7000, seasons: [] });
  expect(titles[2].seasons).toEqual([{ number: 2, addedAt: 9000 }]);
  const { animeLibraries } = parseRecap({
    ...channels,
    BOT_STAGE: 'production',
    RECAP_ANIME_LIBRARIES: ' cartoon+kids, ANIME ,, altro, Sbagliata',
  })!;
  const named = await readLibraryTitles(client, config, signal, animeLibraries);
  expect(named.titles.map(({ kind }) => kind)).toEqual(['film', 'anime', 'series', 'anime']);
  expect(named.warnings).toEqual([
    expect.stringMatching(/non trovo.*"Sbagliata"\..*"Film", "Cartoon \+ Kids", "Serie", "Anime"/),
    expect.stringMatching(/non le legge; "altro"\./),
  ]);
  client.sectionSeasons.mockRejectedValueOnce(new Error('offline'));
  await expect(readLibraryTitles(client, config, signal)).rejects.toThrow();
});
