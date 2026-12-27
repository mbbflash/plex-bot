import { ADMIN, askBot, LOG } from './support/ask-bot';
import { onPlex, series, upTo } from './support/ask-titles';

jest.mock('../src/infrastructure/google-document', () => ({ createDocument: jest.fn() }));

const HOME = '🏠 Torna all’inizio';
const YES = 'Sì, è questa';
const three = { 1: upTo(8), 2: upTo(10), 3: upTo(10) };
const bear = (plex = onPlex(three)) => {
  const chat = askBot();
  chat.world.matches = [series];
  chat.world.details = series;
  chat.world.plex = plex;
  return chat;
};
const confirmed = async (chat: ReturnType<typeof bear>) => {
  await chat.series('the bear');
  await chat.tap(YES);
  return chat;
};

it('asks only about the season that is out and missing', async () => {
  const chat = await confirmed(bear());
  expect(chat.last().text).toBe(
    'The Bear\nSerie TV del 2022\n\nSu Plex ci sono le stagioni 1, 2 e 3. Manca la 4.\n\nLa chiedo a Matteo?'
  );
  expect(chat.buttons()).toEqual(['Sì, chiedi la stagione 4', 'No, mi basta così']);
  await chat.tap('Sì, chiedi la stagione 4');
  expect(chat.last().text).toBe(
    '✅ Fatto!\n\nHo chiesto la stagione 4 di The Bear a Matteo. Quando arriva su Plex ti scrivo io.\n\nHai finito, non devi fare altro.'
  );
  expect(chat.buttons()).toEqual([HOME]);
  expect(chat.requests).toEqual([
    expect.objectContaining({ season: '4', title: 'The Bear', content_type: 'series' }),
  ]);
  expect(chat.last(LOG).text).toContain(
    'Chiesta da @anna\n\nDa aggiungere, episodi 1-10 in italiano\nSu Plex questa stagione non c’è\n\n📨 Nuova'
  );

  await confirmed(chat);
  expect(chat.last().text).toContain(
    '⏳ È in arrivo\n\nAvevi già chiesto la stagione 4 di The Bear a Matteo.'
  );
});

it('ends when what is on Plex is enough', async () => {
  const chat = await confirmed(bear());
  await chat.tap('No, mi basta così');
  expect(chat.last().text).toBe(
    '✅ Va bene!\n\nThe Bear ti aspetta su Plex. Buona visione! 🍿\n\nHai finito. Apri Plex e la trovi lì.'
  );
  expect(chat.requests).toHaveLength(0);
});

it('asks for all the missing seasons with one row and one message', async () => {
  const chat = await confirmed(bear(onPlex({ 1: upTo(8) })));
  expect(chat.last().text).toContain('Su Plex c’è la stagione 1. Mancano le stagioni 2, 3 e 4.');
  await chat.tap('Sì, chiedile');
  expect(chat.last().text).toContain(
    'Ho chiesto le stagioni 2, 3 e 4 di The Bear a Matteo. Quando arrivano su Plex ti scrivo io.'
  );
  expect(chat.requests).toHaveLength(1);
  expect(chat.last(LOG).text).toContain('Stagioni 2, 3 e 4');
  await chat.redeliver();
  expect(chat.requests).toHaveLength(1);
  await confirmed(chat);
  expect(chat.last().text).toContain('Avevi già chiesto le stagioni 2, 3 e 4 di The Bear');
  await chat.write('/richieste');
  expect(chat.last().text).toContain('⏳ The Bear, stagioni 2, 3 e 4 · in arrivo');
  await chat.tap('✅ Aggiunto', ADMIN, LOG);
  expect(chat.last().text).toBe(
    '✅ Sono arrivate!\n\nLe stagioni 2, 3 e 4 di The Bear sono su Plex. Buona visione! 🍿'
  );
});

it('asks for the missing episodes only', async () => {
  const chat = await confirmed(bear(onPlex({ 1: upTo(8), 2: upTo(8), 3: upTo(10), 4: upTo(10) })));
  expect(chat.last().text).toContain(
    'Nella stagione 2 mancano gli episodi 9 e 10.\n\nLi chiedo a Matteo?'
  );
  await chat.tap('Sì, chiedili');
  expect(chat.last().text).toContain('gli episodi 9 e 10 della stagione 2 di The Bear');
  expect(String(chat.requests[0].episode_goals)).toContain('"episodes":[9,10]');
});

it('asks for a whole absent series with one row and one admin message', async () => {
  const chat = await confirmed(bear({ status: 'absent' }));
  expect(chat.last().text).toContain('Ho chiesto The Bear a Matteo, tutta la serie.');
  expect(chat.requests).toHaveLength(1);
  expect(chat.last(LOG).text).toContain('Serie intera, stagioni uscite finora 4');
  await chat.tap('✅ Aggiunto', ADMIN, LOG);
  expect(chat.last().text).toBe('✅ È arrivato!\n\nThe Bear è su Plex. Buona visione! 🍿');
  expect(chat.last().link_preview_options).toEqual({
    url: expect.stringMatching(/^https:\/\/www\.imdb\.com\/it\/title\/tt\d+\//),
    prefer_small_media: true,
  });
});

const complete = { ...three, 4: upTo(10) };

it('offers to follow a complete series only while it goes on', async () => {
  const chat = await confirmed(bear(onPlex(complete)));
  expect(chat.last().text).toContain(
    '✅ C’è già!\n\nThe Bear è su Plex con tutto quello che è uscito finora.'
  );
  expect(chat.buttons()).toEqual([HOME]);

  chat.world.details = { ...series, ongoing: true };
  await confirmed(chat);
  await chat.tap('🔔 Avvisami dei nuovi episodi');
  expect(chat.last().text).toContain('Quando su Plex arrivano nuovi episodi di The Bear');
  expect(chat.follows).toHaveLength(2);
  await confirmed(chat);
  expect(chat.last().text).toContain('Ti scrivo io quando arrivano nuovi episodi.');
  expect(chat.buttons()).toEqual([HOME]);

  chat.world.plex = onPlex({ 4: upTo(10), 5: [1] });
  await chat.bot.recoverLogs();
  expect(chat.last().text).toBe(
    '🔔 Nuovo episodio\n\nSu Plex è arrivato l’episodio 1 della stagione 5 di The Bear. Buona visione! 🍿'
  );
  await chat.write('/richieste');
  expect(chat.last().text).toBe('Ti avviso dei nuovi episodi\n🔔 The Bear');
  await chat.tap('Non avvisarmi più');
  await chat.tap('The Bear');
  expect(chat.last().text).toContain('Non ti avviso più dei nuovi episodi di The Bear.');
  await chat.write('/richieste');
  expect(chat.last().text).toContain('Non hai ancora chiesto niente');
});

it('says since when the last episode is there', async () => {
  const plex = onPlex(complete);
  if (plex.status === 'present' && plex.entries[0].details.kind === 'series') {
    const addedAt = new Date(Date.now() - 24 * 60 * 60 * 1000);
    plex.entries[0].details.latestEpisode = { season: 4, episode: 10, addedAt };
  }
  const chat = await confirmed(bear(plex));
  expect(chat.last().text).toContain('L’ultimo episodio c’è da ieri.');
});

const silent = (plex = onPlex(three)) => {
  const chat = bear(plex);
  chat.world.details = undefined;
  return confirmed(chat);
};

it('lets the person say what is missing when the catalogue does not know', async () => {
  const chat = await silent();
  expect(chat.last().text).toContain('Non so se è uscito altro.\n\nTi basta così?');
  expect(chat.buttons()).toEqual(['Sì, mi basta', 'No, manca qualcosa']);
  await chat.tap('No, manca qualcosa');
  expect(chat.last().text).toBe('The Bear\nSerie TV del 2022\n\nChe cosa manca?');
  expect(chat.buttons().slice(0, 2)).toEqual(['La stagione 4', 'Episodi della stagione 3']);
  await chat.tap('Episodi della stagione 3');
  expect(chat.last().text).toContain('i nuovi episodi della stagione 3 di The Bear');
  expect(String(chat.requests[0].episode_goals)).toContain('"generic":true');
  expect(chat.last(LOG).text).toContain('Su Plex ci sono gli episodi 1-10');

  await confirmed(chat);
  expect(chat.last().text).toContain('Hai già chiesto la stagione 3.');
  await chat.tap('No, manca qualcosa');
  expect(chat.buttons()).not.toContain('Episodi della stagione 3');
  await chat.tap('La stagione 4');
  expect(chat.requests).toHaveLength(2);
});

it('puts the gaps on Plex first among the guesses', async () => {
  const chat = await silent(onPlex({ 1: upTo(8), 3: [1, 3] }));
  await chat.tap('No, manca qualcosa');
  expect(chat.buttons()).toEqual([
    'L’episodio 2, stagione 3',
    'La stagione 2',
    'Un’altra stagione',
    '🏠 Torna all’inizio',
  ]);
});

it('reaches any season and does not close the door on a season already there', async () => {
  const chat = await silent(onPlex({ 1: upTo(8), 3: [1, 3] }));
  await chat.tap('No, manca qualcosa');
  await chat.tap('Un’altra stagione');
  await chat.tap('Stagione 1');
  expect(chat.last().text).toContain('La stagione 1 è già su Plex fino all’episodio 8.');
  await chat.tap('Sì, chiedi i nuovi episodi');
  expect(chat.requests[0]).toMatchObject({ season: '1' });

  await confirmed(chat);
  await chat.tap('No, manca qualcosa');
  await chat.tap('Un’altra stagione');
  await chat.tap('Altre stagioni');
  expect(chat.buttons().slice(0, 8)).toEqual(upTo(8).map((n) => `Stagione ${n + 8}`));
  await chat.tap('Stagione 12');
  expect(chat.requests[1]).toMatchObject({ season: '12' });
});

it('cancels one season from the list', async () => {
  const chat = await confirmed(bear());
  await chat.tap('Sì, chiedi la stagione 4');
  await chat.write('/richieste');
  expect(chat.last().text).toContain('Ancora in corso\n⏳ The Bear, stagione 4 · in arrivo');
  await chat.tap('Annulla una richiesta');
  await chat.tap('The Bear, stagione 4');
  await chat.tap('Sì, annulla');
  expect(chat.last().text).toContain('Ho annullato la richiesta di The Bear, stagione 4.');
  expect(chat.requests[0].status).toBe('annullata');
});

it('names the season when it cannot be found yet', async () => {
  const chat = await confirmed(bear());
  await chat.tap('Sì, chiedi la stagione 4');
  await chat.tap('⏸️ In attesa', ADMIN, LOG);
  await chat.bot.recoverLogs();
  expect(chat.last().text).toContain(
    '⏸️ Per ora non si trova\n\nLa stagione 4 di The Bear non si trova ancora'
  );
  expect(chat.last().link_preview_options).toEqual({ is_disabled: true });
});

it('asks which episode has a problem and offers what is missing', async () => {
  const chat = bear();
  await chat.write('/aiuto');
  await chat.tap('Qualcosa non funziona');
  await chat.tap('Un titolo ha un problema');
  await chat.answer('the bear');
  await chat.tap(YES);
  expect(chat.buttons()).toEqual([
    'Non è in italiano',
    'Mancano i sottotitoli',
    'Non parte o si blocca',
    'Si vede male',
    'Altro',
    'Manca una stagione o un episodio',
    HOME,
  ]);
  await chat.tap('Non è in italiano');
  expect(chat.last().text).toBe(
    'The Bear\nScrivimi quale puntata, per esempio stagione 2 episodio 3.'
  );
  await chat.write('stagione 1 episodio 4');
  expect(chat.last().text).toContain('Ho detto a Matteo che The Bear non è in italiano.');
  expect(chat.last(LOG).text).toContain('stagione 1 episodio 4');
});
