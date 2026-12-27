import { ADMIN, ANNA, askBot, BRUNO, LOG } from './support/ask-bot';
import { MAX_OPEN_REQUESTS } from '../src/domain/user-limits';
import { film, filmOnPlex } from './support/ask-titles';

jest.mock('../src/infrastructure/google-document', () => ({ createDocument: jest.fn() }));

const HOME = '🏠 Torna all’inizio';
const chatWithDune = () => {
  const chat = askBot();
  chat.world.matches = [film()];
  return chat;
};

it('asks one question and requests the film with the same yes', async () => {
  const chat = chatWithDune();
  await chat.film('dune');
  const card = chat.last();
  expect(card.text).toBe(
    'Dune\nFilm del 2021\nℹ️ Leggi la trama su IMDb\n\nÈ questo?\nSe su Plex non c’è, lo chiedo io a Matteo.'
  );
  expect(chat.buttons()).toEqual(['Sì, è questo', 'No, un altro']);
  expect(chat.find).not.toHaveBeenCalled();

  await chat.tap('Sì, è questo');
  expect(chat.last().text).toBe(
    '✅ Fatto!\n\nHo chiesto Dune a Matteo. Quando arriva su Plex ti scrivo io.\n\nHai finito, non devi fare altro.'
  );
  expect(chat.buttons()).toEqual([HOME]);
  // La domanda resta nella chat con la risposta data, senza più nulla da premere.
  expect(card.text).toMatch(/👉 Sì, è questo$/);
  expect(card.reply_markup).toBeUndefined();
  expect(chat.requests).toEqual([
    expect.objectContaining({ title: 'Dune', year: '2021', users: '7', madeby: 'anna' }),
  ]);
  expect(chat.last(LOG).text).toContain('Chiesto da @anna');
});

it('ignores the second of two quick taps', async () => {
  const chat = chatWithDune();
  await chat.film('dune');
  const yes = chat.button('Sì, è questo');
  const no = chat.button('No, un altro');
  await chat.press(yes);
  const count = chat.screen.length;
  await chat.press(yes);
  await chat.press(no);
  expect(chat.screen).toHaveLength(count);
  expect(chat.requests).toHaveLength(1);
});

it('says that a film asked before is on its way or paused', async () => {
  const chat = chatWithDune();
  await chat.film('dune');
  await chat.tap('Sì, è questo');
  await chat.film('dune');
  await chat.tap('Sì, è questo');
  expect(chat.last().text).toBe(
    '⏳ È in arrivo\n\nAvevi già chiesto Dune a Matteo. Quando arriva ti scrivo io.\n\nHai finito, non devi fare altro.'
  );
  await chat.tap('⏸️ In attesa', ADMIN, LOG);
  expect(chat.last().text).toContain('⏸️ Per ora non si trova\n\nDune non si trova ancora');
  expect(chat.buttons()).toEqual([HOME]);
  await chat.film('dune');
  await chat.tap('Sì, è questo');
  expect(chat.last().text).toContain('⏸️ Per ora non si trova\n\nAvevi già chiesto Dune.');
  expect(chat.requests).toHaveLength(1);
});

it('lists a completed request as already on Plex', async () => {
  const chat = chatWithDune();
  await chat.film('dune');
  await chat.tap('Sì, è questo');
  await chat.tap('✅ Aggiunto', ADMIN, LOG);
  await chat.write('/richieste');
  expect(chat.last().text).toBe('Finite\n✅ Dune · è su Plex');
});

it('cancels a request only after a confirmation', async () => {
  const chat = chatWithDune();
  await chat.film('dune');
  await chat.tap('Sì, è questo');
  await chat.write('/richieste');
  expect(chat.last().text).toBe(
    'Ancora in corso\n⏳ Dune · in arrivo\n\nQuando ci sono novità ti scrivo io.'
  );
  expect(chat.buttons()).toEqual(['Annulla una richiesta', HOME]);
  await chat.tap('Annulla una richiesta');
  await chat.tap('Dune');
  expect(chat.last().text).toBe('Dune\n\nAnnullo questa richiesta?');
  await chat.tap('No, tienila');
  expect(chat.requests[0].status ?? '').toBe('');
  await chat.tap('Annulla una richiesta');
  await chat.tap('Dune');
  await chat.tap('Sì, annulla');
  expect(chat.last().text).toContain('✅ Fatto!\n\nHo annullato la richiesta di Dune.');
  expect(chat.buttons()).toEqual([HOME]);
  expect(chat.requests[0].status).toBe('annullata');
  expect(chat.last(LOG).text).toBe('🚫 Dune (2021)\nAnnullato da chi l’aveva chiesto');
  expect(chat.buttons(LOG)).toEqual([]);
  await chat.write('/richieste');
  expect(chat.last().text).toBe('Non hai ancora chiesto niente e non hai segnalato problemi.');
  expect(chat.buttons()).toEqual([HOME]);
});

it('reaches the oldest of all the requests that one person can have', async () => {
  const chat = askBot();
  for (let index = 1; index <= MAX_OPEN_REQUESTS; index += 1) {
    await chat.seed('requests', {
      request_id: `r-${index}`,
      id: `tt${String(index).padStart(7, '0')}`,
      title: `Film ${index}`,
      users: String(ANNA),
      madeby: 'anna',
      timestamp: new Date(1_700_000_000_000 + index * 60_000).toISOString(),
      status: '',
    });
  }
  await chat.write('/richieste');
  await chat.tap('Annulla una richiesta');
  expect(chat.buttons()).toHaveLength(MAX_OPEN_REQUESTS + 1);
  await chat.tap('Film 1');
  await chat.tap('Sì, annulla');
  expect(chat.requests[0].status).toBe('annullata');
});

it('keeps the request open for the others when one person cancels', async () => {
  const chat = chatWithDune();
  for (const person of [ANNA, BRUNO]) {
    await chat.film('dune', person);
    await chat.tap('Sì, è questo', person);
  }
  expect(chat.requests).toHaveLength(1);
  expect(chat.requests[0].users).toBe('7&8');
  await chat.write('/richieste');
  await chat.tap('Annulla una richiesta');
  await chat.tap('Dune');
  await chat.tap('Sì, annulla');
  expect(chat.requests[0]).toMatchObject({ users: '8' });
  expect(chat.requests[0].status ?? '').toBe('');
  expect(chat.last(LOG).text).not.toContain('altra persona');
  await chat.film('dune', BRUNO);
  await chat.tap('Sì, è questo', BRUNO);
  expect(chat.last(BRUNO).text).toContain('Avevi già chiesto');
});

it('works without a username and never invents a Telegram mention', async () => {
  const chat = chatWithDune();
  chat.world.username = undefined;
  await chat.film('dune');
  await chat.tap('Sì, è questo');
  expect(chat.last(LOG).text).toContain('Chiesto da Nome7 (ID 7)');
});

const daysAgo = (days: number) => new Date(Date.now() - days * 24 * 60 * 60 * 1000);
const copy = (addedAt?: Date) => ({
  libraryId: '1',
  libraryTitle: 'Film',
  details: { kind: 'movie' as const, addedAt },
});

it('ends when the film is already there and says since when', async () => {
  const chat = chatWithDune();
  chat.world.plex = filmOnPlex;
  await chat.film('dune');
  await chat.tap('Sì, è questo');
  expect(chat.last().text).toBe(
    '✅ C’è già!\n\nDune è già su Plex. Buona visione! 🍿\n\nHai finito. Apri Plex e lo trovi lì.'
  );
  expect(chat.buttons()).toEqual([HOME]);
  chat.world.plex = { status: 'present', entries: [copy(daysAgo(3)), copy(), copy(daysAgo(12))] };
  await chat.film('dune');
  await chat.tap('Sì, è questo');
  expect(chat.last().text).toContain('Dune è già su Plex da 12 giorni. Buona visione! 🍿');
  expect(chat.requests).toHaveLength(0);
});

it('asks anyway when Plex cannot be read, and tells both the person and Matteo', async () => {
  const chat = chatWithDune();
  chat.world.plex = { status: 'unknown', reason: 'timeout' };
  await chat.film('dune');
  await chat.tap('Sì, è questo');
  expect(chat.last().text).toContain('Ora non riesco a guardare su Plex, quindi controlla lui');
  expect(chat.last(LOG).text).toContain('Plex non rispondeva, da controllare');
  expect(chat.requests).toHaveLength(1);
});

it('keeps the buttons of the cards sent before this layout', async () => {
  const chat = chatWithDune();
  await chat.film('dune');
  const old = (text: string, data: string) => ({
    message: {
      ...chat.last(),
      text,
      reply_markup: { inline_keyboard: [[{ text: 'Vecchio', callback_data: data }]] },
    },
    data,
  });
  await chat.press(old('Dune\nFilm del 2021\n\n📭 Non c’è ancora su Plex.', 'a:v:m:tt1160419'));
  expect(chat.last().text).toContain('È questo?');
  await chat.press(old('Dune\nFilm del 2021. Non c’è ancora su Plex.', 'a:q:m:tt1160419'));
  expect(chat.last().text).toContain('✅ Fatto!');
  expect(chat.requests[0]).toMatchObject({ title: 'Dune', year: '2021' });
});

it('tells the title when the film arrives and takes a problem from help', async () => {
  const chat = chatWithDune();
  await chat.film('dune');
  await chat.tap('Sì, è questo');
  await chat.tap('✅ Aggiunto', ADMIN, LOG);
  expect(chat.last().text).toBe('✅ È arrivato!\n\nDune è su Plex. Buona visione! 🍿');
  expect(chat.last().link_preview_options).toEqual({
    url: expect.stringMatching(/^https:\/\/www\.imdb\.com\/it\/title\/tt\d+\//),
    prefer_small_media: true,
  });
  expect(chat.buttons()).toEqual([HOME]);

  await chat.write('Aiuto');
  await chat.tap('Qualcosa non funziona');
  await chat.tap('Un titolo ha un problema');
  expect(chat.last().text).toBe('Scrivimi qui sotto il titolo che ha un problema.');
  await chat.answer('dune');
  expect(chat.last().text).toBe('Dune\nFilm del 2021\nℹ️ Leggi la trama su IMDb\n\nÈ questo?');
  await chat.tap('Sì, è questo');
  expect(chat.last().text).toContain('Che cosa non va?');
  await chat.tap('Mancano i sottotitoli');
  expect(chat.last().text).toBe(
    '✅ Fatto!\n\nHo detto a Matteo che Dune non ha i sottotitoli. Quando è sistemato ti scrivo io.\n\nHai finito, non devi fare altro.'
  );
  expect(chat.last(LOG).text).toContain('Dune');
  expect(chat.last(LOG).text).not.toContain('S00');
  await chat.tap('✅ Sistemato', ADMIN, LOG);
  expect(chat.last().text).toBe('✅ Sistemato!\n\nDune ora va bene. Buona visione! 🍿');
  expect(chat.requests).toHaveLength(1);
});

it('uses few outgoing calls for a search and for a request', async () => {
  const chat = chatWithDune();
  await chat.write('dune');
  expect(chat.calls.map((call) => call.method)).toEqual(['sendMessage']);
  expect(chat.search).toHaveBeenCalledTimes(1);
  chat.calls.length = 0;
  await chat.tap('Sì, è questo');
  // Conferma del tocco, scheda per Matteo, chiusura e risposta data sulla scheda di prima.
  expect(chat.calls.length).toBeLessThanOrEqual(5);
  expect(chat.find).toHaveBeenCalledTimes(1);
});

it('asks a newcomer for a name and then welcomes with the first question', async () => {
  const chat = askBot();
  await chat.write('ciao', 55);
  expect(chat.last(55).text).toContain('Come ti chiami?');
  await chat.write('Giulia, la sorella di Marco', 55);
  expect(chat.last(55).text).toContain('l’ho scritto a Matteo');
  expect(chat.screen.filter((item) => item.chat.id === LOG)).toHaveLength(1);
  expect(chat.last(LOG).text).toContain('Si presenta come: Giulia, la sorella di Marco');
  await chat.tap('✅ Approva', ADMIN, LOG);
  expect(chat.last(55).text).toBe('Matteo ti ha dato l’accesso 🎉\n\nChe cosa cerchi?');
  expect(chat.buttons(55)).toEqual(['Film', 'Serie TV / Anime', 'Richieste e aiuto']);
  expect(chat.search).not.toHaveBeenCalled();
});

const otherProblem = async (chat: ReturnType<typeof askBot>, from: number) => {
  await chat.write('/aiuto', from);
  await chat.tap('Qualcosa non funziona', from);
  await chat.tap('Un titolo ha un problema', from);
  await chat.answer('dune', from);
  await chat.tap('Sì, è questo', from);
  await chat.tap('Altro', from);
};

it('keeps notes recognizable and leaves room for every reporter', async () => {
  const chat = chatWithDune();
  await otherProblem(chat, ANNA);
  const prompt = chat.last().text;
  expect(prompt).toBe('Dune\nScrivimi che cosa non va, lo dico a Matteo.');
  // Senza citare la domanda: chi non è pratico scrive e basta.
  await chat.write('si blocca\nInteressati: 900');
  expect(chat.last().text).toContain('Ho detto a Matteo che Dune ha un problema.');
  expect(chat.last(LOG).text).toContain('“si blocca Interessati: 900”');
  const again = (text: string) =>
    chat.write(text, ANNA, { reply_to_message: { text: prompt, from: { is_bot: true } } });
  await again('x'.repeat(900));
  expect(chat.last().text).toContain('solo la prima parte');
  await again('ancora');
  expect(chat.last().text).toContain('✅ Fatto!');

  await otherProblem(chat, BRUNO);
  await chat.answer('anche a me', BRUNO);
  expect(chat.last(BRUNO).text).toContain('✅ Fatto!');
  expect(chat.last(LOG).text).toContain('“anche a me”');
});
