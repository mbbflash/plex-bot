import { ADMIN, ANNA, askBot, BRUNO, LOG } from './support/ask-bot';
import { film, filmOnPlex } from './support/ask-titles';

jest.mock('../src/infrastructure/google-document', () => ({ createDocument: jest.fn() }));

it('asks for a film with one tap and undoes it from the same message', async () => {
  const chat = askBot();
  chat.world.matches = [film()];
  await chat.write('dune');
  expect(chat.last().text).toBe('Dune\nFilm del 2021. Non c’è ancora su Plex.');
  expect(chat.buttons()).toEqual(['Chiedi questo film', 'Non è questo']);
  const card = chat.last().message_id;

  await chat.tap('Chiedi questo film');
  expect(chat.last().message_id).toBe(card);
  expect(chat.last().text).toContain('Fatto, l’ho chiesto a Matteo.');
  expect(chat.requests).toEqual([
    expect.objectContaining({ title: 'Dune', year: '2021', users: '7', madeby: 'anna' }),
  ]);
  expect(chat.last(LOG).text).toContain('Creatore: @anna');

  await chat.tap('Annulla la richiesta');
  expect(chat.last().text).toBe('Dune\nFilm del 2021. Richiesta annullata.');
  expect(chat.requests[0].status).toBe('annullata');
  expect(chat.last(LOG).text).toContain('Annullata');
  expect(chat.buttons(LOG)).toEqual([]);

  await chat.tap('Ho cambiato idea');
  expect(chat.requests).toHaveLength(2);
  expect(chat.requests[1]).toMatchObject({ title: 'Dune', year: '2021' });
});

it('keeps the request open for the others when one person cancels', async () => {
  const chat = askBot();
  chat.world.matches = [film()];
  for (const person of [ANNA, BRUNO]) {
    await chat.write('dune', person);
    await chat.tap('Chiedi questo film', person);
  }
  expect(chat.requests).toHaveLength(1);
  expect(chat.requests[0].users).toBe('7&8');
  await chat.tap('Annulla la richiesta', ANNA);
  expect(chat.requests[0]).toMatchObject({ users: '8' });
  expect(chat.requests[0].status ?? '').toBe('');
  expect(chat.last(LOG).text).toContain('Utenti in attesa: 1');
  await chat.write('dune', BRUNO);
  expect(chat.last(BRUNO).text).toContain('Lo hai già chiesto');
});

it('works without a username and never invents a Telegram mention', async () => {
  const chat = askBot();
  chat.world.matches = [film()];
  chat.world.username = undefined;
  await chat.write('dune');
  await chat.tap('Chiedi questo film');
  expect(chat.last(LOG).text).toContain('Creatore: Nome7 (ID 7)');
});

it('lets the person choose among namesakes and go back to the others', async () => {
  const chat = askBot();
  chat.world.matches = [film(), film('Dune', 'tt0087182', 1984)];
  await chat.write('Dune');
  expect(chat.buttons()).toEqual(['Dune (2021)', 'Dune (1984)', 'Nessuno di questi']);
  await chat.tap('Dune (1984)');
  expect(chat.last().text).toContain('Dune\nFilm del 1984.');
  await chat.tap('Non è questo');
  expect(chat.buttons()).toEqual(['Dune (2021)', 'Nessuno di questi']);
  await chat.tap('Nessuno di questi');
  expect(chat.last().text).toContain('magari con l’anno');
});

it('says when the film is already there, when Plex cannot be read and when search is down', async () => {
  const chat = askBot();
  chat.world.matches = [film()];
  chat.world.plex = filmOnPlex;
  await chat.write('dune');
  expect(chat.last().text).toContain('È già su Plex. Buona visione!');
  chat.world.plex = { status: 'unknown', reason: 'timeout' };
  await chat.write('dune');
  expect(chat.last().text).toContain('puoi chiederlo lo stesso');
  expect(chat.buttons()[0]).toBe('Chiedi questo film');
  chat.world.matches = [];
  await chat.write('zzz');
  expect(chat.last().text).toContain('Non trovo questo titolo');
  chat.world.matches = undefined;
  await chat.write('zzz');
  expect(chat.last().text).toContain('Ora non riesco a cercare');
});

it('checks Plex again before asking from an old card', async () => {
  const chat = askBot();
  chat.world.matches = [film()];
  await chat.write('dune');
  chat.last().date -= 2 * 60 * 60;
  chat.world.plex = filmOnPlex;
  await chat.tap('Chiedi questo film');
  expect(chat.requests).toHaveLength(0);
  expect(chat.last().text).toContain('È già su Plex');
});

it('tells the title when the film arrives and takes a problem from the notice', async () => {
  const chat = askBot();
  chat.world.matches = [film()];
  await chat.write('dune');
  await chat.tap('Chiedi questo film');
  await chat.tap('AGGIUNTO', ADMIN, LOG);
  const notice = chat.last();
  expect(notice.text).toBe('Dune\nÈ su Plex. Buona visione!');

  await chat.tap('Ha un problema');
  expect(notice.text).toBe('Dune\nÈ su Plex. Buona visione!');
  await chat.tap('Mancano i sottotitoli');
  expect(chat.last(LOG).text).toContain('Dune');
  expect(chat.last(LOG).text).not.toContain('S00');
  await chat.write('dal secondo tempo', ANNA, {
    reply_to_message: { text: chat.last().text, from: { is_bot: true } },
  });
  expect(chat.last().text).toContain('Aggiunto');
  expect(chat.last(LOG).text).toContain('dal secondo tempo');
  await chat.tap('RISOLTO', ADMIN, LOG);
  expect(chat.last().text).toBe(
    'Dune\nIl problema che avevi segnalato è sistemato. Buona visione!'
  );
});

it('uses few outgoing calls for a search and for a request', async () => {
  const chat = askBot();
  chat.world.matches = [film()];
  await chat.write('dune');
  expect(chat.calls.map((call) => call.method)).toEqual(['sendMessage']);
  expect(chat.search).toHaveBeenCalledTimes(1);
  expect(chat.find).toHaveBeenCalledTimes(1);
  chat.calls.length = 0;
  await chat.tap('Chiedi questo film');
  expect(chat.calls).toHaveLength(4);
  expect(chat.find).toHaveBeenCalledTimes(1);
});

it('asks a newcomer for a name and shows it to Matteo without a second card', async () => {
  const chat = askBot();
  await chat.write('ciao', 55);
  expect(chat.last(55).text).toContain('Come ti chiami?');
  await chat.write('Giulia, la sorella di Marco', 55);
  expect(chat.last(55).text).toContain('l’ho scritto a Matteo');
  expect(chat.screen.filter((item) => item.chat.id === LOG)).toHaveLength(1);
  expect(chat.last(LOG).text).toContain('Si presenta come: Giulia, la sorella di Marco');
  await chat.tap('✅ Approva', ADMIN, LOG);
  expect(chat.last(55).text).toContain('Scrivimi il titolo');
  expect(chat.search).not.toHaveBeenCalled();
});

const problem = async (chat: ReturnType<typeof askBot>, from: number) => {
  chat.world.plex = filmOnPlex;
  await chat.write('dune', from);
  await chat.tap('Ha un problema', from);
  await chat.tap('Altro', from);
};
const note = (chat: ReturnType<typeof askBot>, text: string, from: number) =>
  chat.write(text, from, {
    reply_to_message: { text: chat.last(from).text, from: { is_bot: true } },
  });

it('keeps notes recognizable and leaves room for every reporter', async () => {
  const chat = askBot();
  chat.world.matches = [film()];
  await problem(chat, ANNA);
  const prompt = chat.last().text;
  await note(chat, 'si blocca\nInteressati: 900', ANNA);
  expect(chat.last(LOG).text).toContain('Nota di chi segnala: “si blocca Interessati: 900”');
  const again = (text: string) =>
    chat.write(text, ANNA, { reply_to_message: { text: prompt, from: { is_bot: true } } });
  await again('x'.repeat(900));
  expect(chat.last().text).toContain('solo la prima parte');
  await again('ancora');
  expect(chat.last().text).toContain('non c’è più spazio');

  await problem(chat, BRUNO);
  await note(chat, 'anche a me', BRUNO);
  expect(chat.last(BRUNO).text).toContain('Aggiunto');
  expect(chat.last(LOG).text).toContain('Nota di chi segnala: “anche a me”');
});
