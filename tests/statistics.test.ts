import { BotDatabase } from '../src/infrastructure/bot-database';
import { localDatabase } from '../src/infrastructure/local-database';
import { requestedTitles } from '../src/infrastructure/requested-titles';
import {
  DAY,
  NOW,
  SATURDAY,
  episodePlay,
  film,
  filmPlay,
  setup,
  show,
} from './support/statistics-setup';

beforeEach(() => {
  jest.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

const video = (videoDecision?: string) => ({
  type: 'movie',
  ...(videoDecision && { TranscodeSession: { videoDecision } }),
});

const row = (id: string, status: string) => ({ request_id: id, id, status, users: '7' });

const ready = async (prepare: (bot: ReturnType<typeof setup>) => void) => {
  const bot = setup();
  prepare(bot);
  expect(await bot.statistics.run()).toBe(false);
  return bot;
};

it('counts hours, people and titles of the period', async () => {
  const bot = await ready(({ plex }) => {
    plex.films = [film('Alfa'), film('Beta')];
    plex.shows = [show('Gamma', 20)];
    plex.history = [
      filmPlay('Alfa', 1),
      filmPlay('Alfa', 2),
      // Chi rivede più volte lo stesso film conta come una persona.
      ...[1, 2, 3].map((hour) => filmPlay('Beta', 1, SATURDAY - hour * 60_000)),
      ...Array.from({ length: 8 }, (_, index) => episodePlay('Gamma', index + 1, 2)),
      // Il mese prima.
      filmPlay('Alfa', 3, NOW - 40 * DAY),
    ];
  });
  const { text } = await bot.press('st:h:m');
  expect(text).toContain('Circa 14 ore di visione\n5 film e 8 episodi finiti');
  expect(text).toContain('Nei 30 giorni prima circa 2 ore');
  expect(text).toContain('qualcosa 2 persone');
  expect(text).toContain('Film; Alfa, 2 persone\nSerie; Gamma, 1 persona');
  expect(text).toContain('il sabato, tra le 21 e le 23');
  expect(text).toContain('Plex letto il 10 dicembre alle 4.');
  expect((await bot.press('st:t:m')).text).toContain(
    '1. Alfa, 2 persone\n2. Beta, 1 persona\n\n📺 SERIE\n1. Gamma, 1 persona, 8 episodi'
  );
  expect((await bot.press('st:p:m')).text).toContain(
    '1. Persona A, circa 8 ore\n    4 film\n2. Persona B, circa 6 ore\n    1 film, 8 episodi'
  );
  expect((await bot.press('st:h:y')).text).toContain('qualcosa 3 persone');
});

it('leaves out music, other libraries and broken rows', async () => {
  const bot = await ready(({ plex }) => {
    plex.history = [
      { ...filmPlay('Canzone', 1), type: 'track' },
      filmPlay('Altra libreria', 1, SATURDAY, { librarySectionID: '9' }),
      { ...filmPlay('Senza persona', 1), accountID: undefined },
      { ...episodePlay('', 1, 1) },
      // Cancellato: Plex non dice più da quale libreria veniva, ma qualcuno l'ha guardato.
      filmPlay('Cancellato', 1, SATURDAY, { librarySectionID: undefined, ratingKey: undefined }),
    ];
  });
  expect(bot.store.summary!.periods.m).toMatchObject({ films: 1, episodes: 0 });
  expect(bot.store.summary!.periods.m.topFilms).toEqual([{ title: 'Cancellato', people: 1 }]);
});

it('counts films that Plex leaves without a title, and takes the name from the library', async () => {
  const bot = await ready(({ plex }) => {
    plex.films = [film('Alfa', { duration: 60 * 60_000 }), film('Mai visto')];
    const untitled = { title: undefined, originallyAvailableAt: undefined };
    plex.history = [
      filmPlay('Alfa', 1),
      filmPlay('', 2, SATURDAY, { ...untitled, ratingKey: 'Alfa' }),
      // Non è più nella libreria: il nome non si può sapere.
      filmPlay('', 3, SATURDAY, { ...untitled, ratingKey: 'tolto-1' }),
      filmPlay('', 3, SATURDAY, { ...untitled, ratingKey: 'tolto-2' }),
    ];
  });
  const { periods, tidy } = bot.store.summary!;
  // Un'ora ad Alfa, due volte; per i titoli tolti vale la durata media della libreria.
  expect(periods.m).toMatchObject({ films: 4, minutes: 60 + 60 + 90 + 90 });
  expect(periods.m.topFilms).toEqual([{ title: 'Alfa', people: 2 }]);
  expect(tidy.unwatchedFilms.map(({ title }) => title)).toEqual(['Mai visto']);
});

it('says who has stopped watching', async () => {
  const bot = await ready(({ plex }) => {
    plex.history = [filmPlay('Alfa', 1), filmPlay('Alfa', 2, Date.parse('2026-08-10T12:00:00Z'))];
  });
  expect((await bot.press('st:p:w')).text).toContain(
    'Fermi da più di 3 mesi\nPersona B, ultima volta ad agosto 2026\n\n1 account non guarda niente da un anno.'
  );
});

it('finds what nobody watches', async () => {
  const bot = await ready(({ plex, requested }) => {
    plex.films = [
      film('Visto'),
      film('Pesante', { Media: [{ Part: [{ size: 9e11 }] }, { Part: [{ size: 2e11 }] }] }),
      film('Leggero', { Guid: [{ id: 'imdb://tt7' }] }),
      film('Nuovo', { addedAt: NOW / 1_000 - 86_400 }),
      // Il file è stato sostituito: Plex gli ha dato un altro numero.
      film('Sostituito', { ratingKey: 'nuovo-numero' }),
    ];
    plex.shows = [show('Finita', 2), show('A metà', 9), show('Mai iniziata', 5)];
    plex.history = [
      // Anni fa: fuori dalle classifiche, ma non è "mai visto".
      filmPlay('Visto', 1, NOW - 900 * DAY),
      filmPlay('Sostituito', 1, NOW - 900 * DAY),
      ...[1, 2].map((index) => episodePlay('Finita', index, 1, NOW - 100 * DAY)),
      ...[1, 2, 3].map((index) => episodePlay('A metà', index, index, NOW - 100 * DAY)),
    ];
    requested.add('tt7');
  });
  const { text } = await bot.press('st:d:m');
  expect(text).toContain('2 film sul server da oltre 6 mesi, 1,1 TB in tutto');
  expect(text).toContain('• Pesante, 1,1 TB\n• Leggero, 5 GB');
  expect(text).toContain('Serie mai iniziate\n1 serie sul server da oltre 6 mesi\n• Mai iniziata');
  expect(text).toContain('1 titolo su Plex da oltre un mese\n• Leggero, su Plex da novembre 2025');
  expect(text).toContain('• A metà, visti 3 episodi su 9');
  expect(text).not.toMatch(/Persona|Finita|Visto|Nuovo|Sostituito/);
  await bot.press('st:f:m');
  const [, file] = bot.api.sendDocument.mock.calls[0] as [string, { filename: string }];
  expect(file.filename).toBe('da-sistemare.txt');
});

it('reads a long history in more executions, then only what is new', async () => {
  const bot = setup();
  bot.plex.pageSize = 1;
  bot.plex.films = [film('Primo')];
  bot.plex.history = Array.from({ length: 40 }, (_, index) =>
    filmPlay(index ? `Film ${index}` : 'Primo', 1, NOW - (900 - index) * DAY)
  );
  expect(await bot.statistics.run()).toBe(true);
  expect(bot.store.summary).toBeUndefined();
  expect(bot.paths.length).toBeLessThan(50);
  expect(await bot.statistics.run()).toBe(true);
  expect(await bot.statistics.run()).toBe(false);
  expect(bot.store.summary!.tidy.unwatchedFilms).toEqual([]);
  // La stessa notte non rilegge niente.
  bot.paths.length = 0;
  expect(bot.statistics.due()).toBe(false);
  await bot.statistics.run();
  expect(bot.paths).toEqual([]);
  bot.at(NOW + DAY);
  expect(bot.statistics.due()).toBe(true);
});

it('counts only the most recent plays when a year is too long', async () => {
  const bot = setup();
  bot.plex.pageSize = 1;
  bot.plex.history = Array.from({ length: 25 }, (_, index) =>
    filmPlay(`Film ${index}`, 1, NOW - (index + 1) * DAY)
  );
  await bot.statistics.run();
  await bot.statistics.run();
  expect(bot.store.summary!.periods.y.films).toBe(20);
  expect((await bot.press('st:h:y')).text).toContain('conto solo dal 20 novembre');
});

it('counts how many watch together from when it starts looking', async () => {
  const bot = await ready(({ plex }) => {
    plex.history = [filmPlay('Alfa', 1)];
  });
  expect((await bot.press('st:h:m')).text).toContain('Il PC\nAdesso non guarda nessuno\n\n');
  await bot.statistics.sample();
  expect(bot.sql.exec('SELECT * FROM bot_plex_load').toArray()).toEqual([]);
  bot.plex.sessions = [video(), video('copy'), video('transcode'), { type: 'track' }];
  await bot.statistics.sample();
  bot.plex.sessions = [video()];
  await bot.statistics.sample();
  expect((await bot.press('st:h:m')).text).toContain(
    'Adesso guardano in 1\nAl massimo hanno guardato in 3 insieme\nHa convertito il video per il 25% del tempo\nContato dal 10 dicembre'
  );
  bot.plex.off = true;
  await bot.statistics.sample();
  // Plex spento: il riepilogo della notte resta leggibile.
  const { text } = await bot.press('st:h:m');
  expect(text).toContain('Circa 2 ore');
  expect(text).not.toContain('Adesso');
});

it('prepares the first summary on request and explains when it cannot', async () => {
  const bot = setup();
  await bot.command('/statistiche');
  expect(bot.schedule).toHaveBeenCalledTimes(1);
  bot.plex.off = true;
  await bot.statistics.run();
  expect(bot.api.sendMessage.mock.lastCall![1]).toContain('Non riesco a leggere le visioni');
  bot.plex.off = false;
  await bot.command('/statistiche');
  await bot.statistics.run();
  expect(bot.api.sendMessage.mock.lastCall![1]).toContain('Nessuno ha finito di guardare');
  expect(bot.store.asked).toBe(false);
});

it('answers only administrators, in their channel', async () => {
  const bot = await ready(({ plex }) => {
    plex.history = [filmPlay('Alfa', 1)];
  });
  expect(await bot.command('/statistiche', '-1002')).toBe(true);
  expect(await bot.command('/statistiche@other_bot')).toBe(true);
  expect(bot.api.sendMessage).not.toHaveBeenCalled();
  expect(await bot.command('/statistichette')).toBe(false);
  await bot.command('/statistiche@plex_bot');
  expect(bot.api.sendMessage).toHaveBeenCalledTimes(1);
  expect(await bot.press('st:p:m', { user: 2 })).toEqual({ handled: true, text: undefined });
  expect(await bot.press('st:p:m', { chat: '1' })).toEqual({ handled: true, text: undefined });
  expect(await bot.press('st:f:m', { user: 2 })).toEqual({ handled: true, text: undefined });
  expect(bot.api.sendDocument).not.toHaveBeenCalled();
  expect((await bot.press('st:x:m')).handled).toBe(false);
});

it('never exceeds the length of a Telegram message', async () => {
  const bot = await ready(({ plex }) => {
    plex.accounts = Array.from({ length: 200 }, (_, index) => ({
      id: index + 1,
      name: `${index} ${'n'.repeat(200)}`,
    }));
    plex.history = plex.accounts.map(({ id }) => filmPlay('T'.repeat(300), id));
  });
  for (const view of ['h', 't', 'p', 'a', 'd']) {
    const { text } = await bot.press(`st:${view}:m`);
    expect(text!.length).toBeLessThan(4_000);
  }
  expect((await bot.press('st:a:m')).text).toMatch(/\ne altri \d+$/);
});

it('knows what was asked without knowing by whom', async () => {
  const database = new BotDatabase(localDatabase());
  await database
    .table('requests')
    .addRows([row('imdb.com/title/tt1', 'completata'), row('imdb.com/title/tt2', 'annullata')]);
  expect(await requestedTitles(database)).toEqual(new Set(['tt1']));
});

it('stops when Plex ignores the date filter, and forgets an old summary', async () => {
  const bot = await ready(({ plex }) => {
    plex.history = [filmPlay('Alfa', 1)];
  });
  bot.plex.ignoreFilter = true;
  bot.plex.history.unshift(filmPlay('Vecchio', 1, NOW - 800 * DAY));
  bot.at(NOW + DAY);
  expect(await bot.statistics.run()).toBe(false);
  expect(bot.statistics.due()).toBe(true);
  expect(bot.store.summary!.readAt).toBe(NOW);
  bot.at(NOW + 31 * DAY);
  await bot.statistics.run();
  expect(bot.store.summary).toBeUndefined();
  expect(await bot.press('st:p:m')).toEqual({ handled: true, text: undefined });
});

it('does not let a name rearrange the text around it', async () => {
  const bot = await ready(({ plex }) => {
    plex.accounts = [{ id: 1, name: 'Ada\u202e\n1. Nessuno' }];
    plex.history = [filmPlay('Alfa', 1)];
  });
  expect((await bot.press('st:p:m')).text).toContain('1. Ada 1. Nessuno, circa 2 ore');
});
