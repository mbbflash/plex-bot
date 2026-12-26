import { setContacts } from '../src/bot/contact';
import { ADMIN, askBot, LOG } from './support/ask-bot';
import { onPlex, series, upTo } from './support/ask-titles';

jest.mock('../src/infrastructure/google-document', () => ({ createDocument: jest.fn() }));

const bear = (plex = onPlex({ 1: upTo(8), 2: upTo(10), 3: upTo(10) })) => {
  const chat = askBot();
  chat.world.matches = [series];
  chat.world.details = series;
  chat.world.plex = plex;
  return chat;
};

it('recommends the season that is out and missing', async () => {
  const chat = bear();
  await chat.series('the bear');
  expect(chat.last().text).toBe(
    'The Bear\nSerie TV del 2022\n\n📺 Su Plex ci sono le stagioni 1, 2 e 3.\nLa stagione 4 è uscita e manca.'
  );
  expect(chat.buttons()).toEqual([
    'Chiedi la stagione 4',
    'Mi serve altro',
    'ℹ️ Scheda su IMDb',
    'Non è questa',
    '🏠 Ricomincia',
  ]);
  await chat.tap('Chiedi la stagione 4');
  expect(chat.last().text).toContain('Fatto, ho chiesto la stagione 4 a Matteo.');
  expect(chat.requests).toEqual([
    expect.objectContaining({ season: '4', title: 'The Bear', content_type: 'series' }),
  ]);
  expect(chat.last(LOG).text).toContain('E01–E10');

  await chat.series('the bear');
  expect(chat.last().text).toContain('Hai già chiesto la stagione 4.');
  expect(chat.buttons()).toEqual([
    'Annulla la richiesta',
    'Mi serve altro',
    'ℹ️ Scheda su IMDb',
    'Non è questa',
    '🏠 Ricomincia',
  ]);
  await chat.tap('Annulla la richiesta');
  expect(chat.requests[0].status).toBe('annullata');
});

it('asks for the missing episodes only', async () => {
  const chat = bear(onPlex({ 1: upTo(8), 2: upTo(8), 3: upTo(10), 4: upTo(10) }));
  await chat.series('the bear');
  expect(chat.last().text).toContain('Nella stagione 2 mancano gli episodi 9 e 10.');
  await chat.tap('Chiedi gli episodi che mancano');
  expect(chat.last().text).toContain('gli episodi 9 e 10 della stagione 2');
  expect(String(chat.requests[0].episode_goals)).toContain('"episodes":[9,10]');
});

it('asks for a whole absent series with one row and one admin message', async () => {
  const chat = bear();
  chat.world.plex = { status: 'absent' };
  await chat.series('the bear');
  expect(chat.last().text).toContain('Non c’è ancora su Plex. Sono uscite 4 stagioni.');
  await chat.tap('Chiedi tutta la serie');
  expect(chat.requests).toHaveLength(1);
  expect(chat.last(LOG).text).toContain('Serie intera, stagioni uscite finora 4');
  await chat.tap('AGGIUNTO', ADMIN, LOG);
  expect(chat.last().text).toBe('The Bear\nÈ su Plex. Buona visione! 🍿');
});

it('offers a season picker and explains a season that is already there', async () => {
  const chat = bear();
  await chat.series('the bear');
  await chat.tap('Mi serve altro');
  await chat.tap('Un’altra stagione');
  await chat.tap('Stagione 2');
  expect(chat.last().text).toContain('La stagione 2 è già su Plex.');
  expect(chat.requests).toHaveLength(0);
});

it('follows a complete series and shows it in the list with a way out', async () => {
  const chat = bear(onPlex({ 1: upTo(8), 2: upTo(10), 3: upTo(10), 4: upTo(10) }));
  await chat.series('the bear');
  expect(chat.last().text).toContain('Su Plex c’è tutto quello che è uscito finora.');
  await chat.tap('Avvisami dei nuovi episodi');
  expect(chat.follows).toHaveLength(2);
  chat.world.plex = onPlex({ 4: upTo(10), 5: [1] });
  await chat.bot.recoverLogs();
  expect(chat.last().text).toBe(
    'The Bear\nSu Plex è arrivato l’episodio 1 della stagione 5. Buona visione! 🍿'
  );
  await chat.write('Le mie richieste');
  expect(chat.last().text).toBe('Ti avviso dei nuovi episodi\n• The Bear');
  await chat.tap('Stop avvisi per The Bear');
  expect(chat.last().text).toContain('Non hai ancora chiesto niente');
});

it('asks for the next season or new episodes when the catalogue does not know them', async () => {
  const chat = bear();
  chat.world.details = undefined;
  await chat.series('the bear');
  expect(chat.last().text).toContain('Non so se è uscito altro.');
  expect(chat.buttons()).toEqual([
    'Nuovi episodi della stagione 3',
    'Chiedi la stagione 4',
    'Mi serve altro',
    'ℹ️ Scheda su IMDb',
    'Non è questa',
    '🏠 Ricomincia',
  ]);
  await chat.tap('Nuovi episodi della stagione 3');
  expect(chat.last().text).toContain('ho chiesto i nuovi episodi della stagione 3');
  expect(String(chat.requests[0].episode_goals)).toContain('"generic":true');
  expect(chat.last(LOG).text).toContain('E01–E10');
  await chat.series('the bear');
  expect(chat.buttons()).not.toContain('Nuovi episodi della stagione 3');
  await chat.tap('Chiedi la stagione 4');
  expect(chat.requests).toHaveLength(2);
});

it('points out gaps on Plex without a catalogue', async () => {
  const chat = bear(onPlex({ 1: upTo(8), 3: [1, 3] }));
  chat.world.details = undefined;
  await chat.series('the bear');
  expect(chat.last().text).toContain(
    'La stagione 2 manca.\nNella stagione 3 manca l’episodio 2.\nNon so se è uscito altro.'
  );
  expect(chat.buttons().slice(0, 3)).toEqual([
    'Chiedi gli episodi che mancano',
    'Chiedi la stagione 4',
    'Chiedi la stagione 2',
  ]);
});

it('reaches any season and does not close the door on a season already there', async () => {
  const chat = bear();
  chat.world.details = undefined;
  await chat.series('the bear');
  await chat.tap('Mi serve altro');
  await chat.tap('Un’altra stagione');
  await chat.tap('Stagione 2');
  expect(chat.last().text).toContain('è già su Plex fino all’episodio 10. Se ne sono usciti altri');
  await chat.tap('Chiedi i nuovi episodi');
  expect(chat.requests[0]).toMatchObject({ season: '2' });

  chat.world.plex = { status: 'absent' };
  await chat.series('the bear');
  await chat.tap('Solo una stagione');
  await chat.tap('Altre stagioni');
  expect(chat.buttons().slice(0, 8)).toEqual(upTo(8).map((n) => `Stagione ${n + 8}`));
  await chat.tap('Stagione 12');
  expect(chat.requests[1]).toMatchObject({ season: '12' });
});

it('lists requests by plain state and cancels from the detail', async () => {
  const chat = bear();
  await chat.series('the bear');
  await chat.tap('Chiedi la stagione 4');
  await chat.write('Le mie richieste');
  expect(chat.last().text).toBe('In arrivo\n• The Bear, stagione 4');
  await chat.tap('The Bear, stagione 4');
  await chat.tap('Annulla la richiesta');
  expect(chat.last().text).toContain('Richiesta annullata');
  await chat.write('Le mie richieste');
  expect(chat.last().text).toContain('Non hai ancora chiesto niente');
});

it('names the season when Matteo adds it', async () => {
  const chat = bear();
  await chat.series('the bear');
  await chat.tap('Chiedi la stagione 4');
  await chat.tap('IN ATTESA', ADMIN, LOG);
  await chat.bot.recoverLogs();
  expect(chat.last().text).toContain('The Bear\nStagione 4. Per ora non si trova');
});

it('welcomes with fixed buttons and answers help', async () => {
  const chat = bear();
  await chat.write('/start');
  expect(chat.last().text).toContain('Scegli qui sotto Film oppure Serie TV / Anime');
  await chat.write('Aiuto');
  await chat.tap('Plex non si apre');
  expect(chat.last().text).toContain('non riesco a controllare Plex');
  await chat.tap('⬅️ Indietro');
  expect(chat.buttons()).not.toContain('Scrivi a Matteo');
  setContacts({ owner: 'https://example.test/uno' });
  await chat.write('Aiuto');
  setContacts();
  expect(chat.buttons()).toContain('Scrivi a Matteo');
});

it('gives the date of the last episode only when nothing is missing', async () => {
  const chat = bear();
  const addedAt = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const plexWith = (seasons: Record<number, number[]>, season: number, episode: number) => {
    const plex = onPlex(seasons);
    if (plex.status === 'present' && plex.entries[0].details.kind === 'series') {
      plex.entries[0].details.latestEpisode = { season, episode, addedAt };
    }
    return plex;
  };
  const three = { 1: upTo(8), 2: upTo(10), 3: upTo(10) };
  chat.world.plex = plexWith({ ...three, 4: upTo(10) }, 4, 10);
  await chat.series('the bear');
  expect(chat.last().text).toBe(
    'The Bear\nSerie TV del 2022\n\n✅ Su Plex c’è tutto quello che è uscito finora. L’ultimo episodio c’è da ieri.'
  );
  chat.world.plex = plexWith(three, 3, 10);
  await chat.series('the bear');
  expect(chat.last().text).not.toContain('da ieri');
});
