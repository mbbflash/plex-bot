import { isTimeFor, lastAppointment } from '../src/domain/radar';
import { next, SATURDAY, setup, show, SUNDAY } from './support/radar-setup';

beforeEach(() => jest.spyOn(console, 'error').mockImplementation(() => {}));
afterEach(() => jest.restoreAllMocks());

const at = (text: string) => Date.parse(text);

it('writes on Sunday evening and on the fifteenth, Italian time', () => {
  expect(lastAppointment('week', at('2026-12-27T17:59:00Z'))).toBe('2026-12-20');
  expect(lastAppointment('week', SUNDAY)).toBe('2026-12-27');
  // D'estate le 19 sono le 17 UTC.
  expect(lastAppointment('week', at('2027-07-04T17:00:00Z'))).toBe('2027-07-04');
  expect(lastAppointment('month', at('2027-01-15T17:59:00Z'))).toBe('2026-12-15');
  expect(lastAppointment('month', at('2027-01-15T18:00:00Z'))).toBe('2027-01-15');
  expect(lastAppointment('month', at('2027-03-01T12:00:00Z'))).toBe('2027-02-15');
});

it('recovers a missed message only while it is still useful', () => {
  expect(isTimeFor('week', SUNDAY, undefined)).toBe(true);
  expect(isTimeFor('week', SUNDAY, '2026-12-27')).toBe(false);
  expect(isTimeFor('week', at('2026-12-29T12:00:00Z'), '2026-12-20')).toBe(true);
  expect(isTimeFor('week', at('2026-12-30T12:00:00Z'), '2026-12-20')).toBe(false);
  expect(isTimeFor('month', at('2027-01-22T12:00:00Z'), undefined)).toBe(true);
  expect(isTimeFor('month', at('2027-01-23T12:00:00Z'), undefined)).toBe(false);
});

const premiere = (season_number: number, air_date: string) => ({
  seasons: [{ season_number, air_date }],
});

it('puts first what is on Plex and what people asked for', async () => {
  const { data, own, state, steps, texts, api } = setup();
  own(1, 2, 3);
  state.wanted = ['tt4', 'tt1'];
  data.shows = [
    show(1, { name: 'Già su Plex', ...next(14, 2, '2026-12-28') }),
    show(2, { name: 'Più avanti', ...premiere(2, '2027-01-14') }),
    show(3, { name: 'Ferma' }),
    show(4, { name: 'Chiesta', ...premiere(3, '2026-12-30') }),
    show(5, { name: 'Nuova', vote_count: 0, vote_average: 0, ...premiere(1, '2027-01-01') }),
    show(6, {
      name: 'Ritorno',
      networks: [{ name: 'AMC' }],
      ...premiere(3, '2026-12-30'),
      'watch/providers': { results: { IT: { flatrate: [{ provider_id: 8 }] } } },
    }),
    show(7, { name: 'Seguita', ...next(6, 6, '2026-12-29') }),
  ];
  data.released = [1, 5, 6, 7];
  await steps();
  expect(texts()).toEqual([
    [
      '📅 Serie in uscita, 28 dicembre - 3 gennaio',
      '',
      '⭐ Su Plex o chieste dagli utenti',
      'Già su Plex',
      'lun 28, stagione 14 episodio 2 · Netflix',
      'Chiesta',
      'mer 30, stagione 3 · Netflix · chiesta dagli utenti',
      '',
      '🆕 Serie nuove',
      'Nuova',
      'ven 1, stagione 1 · Netflix',
      '',
      '🔁 Nuove stagioni',
      'Ritorno',
      'mer 30, stagione 3 · AMC, in Italia Netflix · 8,0',
      '',
      '▶️ Nuove puntate delle più seguite',
      'Seguita',
      'mar 29, stagione 6 episodio 6 · Netflix · 8,0',
      '',
      '🔜 Tra poco, e le hai già su Plex',
      'Più avanti',
      'gio 14 gennaio, stagione 2 · Netflix',
      '',
      'Date del paese d’origine. Dati TMDB e JustWatch.',
    ].join('\n'),
  ]);
  const [, text, { entities }] = api.sendMessage.mock.calls[0] as [
    string,
    string,
    { entities: { type: string; offset: number; length: number; url?: string }[] },
  ];
  const links = entities
    .filter(({ type }) => type === 'text_link')
    .map(({ offset, length, url }) => [text.slice(offset, offset + length), url]);
  expect(links[0]).toEqual(['Già su Plex', 'https://www.imdb.com/it/title/tt1/']);
  expect(links).toHaveLength(6);
});

it('leaves out reality shows, unknown platforms, little known returns and hidden titles', async () => {
  const { data, steps, texts, create } = setup();
  const other = [{ name: 'Canale lontano' }];
  data.shows = [
    show(1, { genres: [{ id: 10764 }], ...premiere(1, '2026-12-28') }),
    show(2, { type: 'Documentary', ...premiere(1, '2026-12-28') }),
    show(3, { networks: other, ...premiere(1, '2026-12-28') }),
    show(4, { vote_count: 49, ...premiere(2, '2026-12-28') }),
    show(5, { vote_average: 6.9, ...next(1, 4, '2026-12-28') }),
    show(6, premiere(2, '2026-12-28')),
    show(7, premiere(2, '2027-01-04')),
  ];
  data.released = [1, 2, 3, 4, 5, 6, 7];
  create().store.hide('s6', true);
  await steps();
  expect(texts()[0]).toContain('Questa settimana non c’è niente da segnalare.');
});

it('looks one episode further when the next one airs tonight', async () => {
  const { data, own, steps, texts } = setup();
  own(1, 2);
  data.shows = [show(1, next(2, 9, '2026-12-27')), show(2, next(1, 8, '2026-12-27'))];
  data.episodes = { '1:2:10': '2027-01-03' };
  await steps();
  expect(texts()[0]).toContain('Serie 1\ndom 3, stagione 2 episodio 10');
  expect(texts()[0]).not.toContain('Serie 2');
});

it('finds a running series that only the trends list knows', async () => {
  const { data, steps, texts } = setup();
  data.shows = [show(1, next(1, 3, '2027-01-03'))];
  data.trending = [1];
  await steps();
  expect(texts()[0]).toContain('Serie 1\ndom 3, stagione 1 episodio 3');
});

it('stays under fifty calls for each execution and remembers the TMDB numbers', async () => {
  const { data, own, steps, state, create } = setup();
  const ids = Array.from({ length: 332 }, (_, index) => index + 1);
  own(...ids);
  data.shows = ids.map((id) => show(id, next(1, 2, '2026-12-27')));
  const first = await steps(60);
  expect(Math.max(...first)).toBeLessThanOrEqual(50);
  expect(data.paths.filter((path) => path.startsWith('find/'))).toHaveLength(332);
  data.paths.length = 0;
  state.now += 7 * 86_400_000;
  await steps(60);
  expect(data.paths.some((path) => path.startsWith('find/'))).toBe(false);
  // Dopo cinque mesi si rileggono: TMDB ne permette al massimo sei.
  expect(create().store.ids(state.now + 150 * 86_400_000).size).toBe(0);
});

it('writes once for each Sunday, and the command does not replace it', async () => {
  const { state, steps, texts, command, create } = setup();
  state.now = SATURDAY;
  expect(create().due()).toBe(false);
  await command('/uscite');
  expect(texts()[0]).toMatch(/^Guardo quali serie/);
  await steps();
  expect(texts()[1]).toContain('27 dicembre - 2 gennaio');
  state.now = SUNDAY;
  await steps();
  await steps();
  expect(texts()).toHaveLength(3);
  expect(create().due()).toBe(false);
});
