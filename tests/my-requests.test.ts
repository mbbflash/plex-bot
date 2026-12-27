import type { ContentIssue } from '../src/domain/tv-state';
import { ANNA, askBot, BRUNO } from './support/ask-bot';

jest.mock('../src/infrastructure/google-document', () => ({ createDocument: jest.fn() }));

type Chat = ReturnType<typeof askBot>;

const seedIssue = (chat: Chat, index: number, changes: Partial<ContentIssue>) => {
  const issue: ContentIssue = {
    id: `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
    kind: 'issue',
    imdb: 'tt0000001',
    season: 0,
    episodes: [],
    reason: 'audio',
    note: '',
    users: [{ user: String(ANNA), chat: ANNA }],
    status: 'active',
    events: [],
    actions: [],
    deliveryFailed: true,
    title: `Titolo ${index}`,
    ...changes,
  };
  return chat.seed('content_issues', { id: issue.id, payload: JSON.stringify(issue) });
};
const seedRequest = (chat: Chat, index: number, title: string, changes: object = {}) =>
  chat.seed('requests', {
    request_id: `r-${index}`,
    id: `tt${String(index).padStart(7, '0')}`,
    title,
    users: String(ANNA),
    madeby: 'anna',
    timestamp: new Date(1_700_000_000_000 - index * 60_000).toISOString(),
    status: '',
    ...changes,
  });

it('lists requests and reports with their outcome, the open ones first', async () => {
  const chat = askBot();
  await seedRequest(chat, 1, 'Dune');
  await seedRequest(chat, 2, 'Tenet', { status: 'attesa' });
  await seedRequest(chat, 3, 'Oppenheimer', { status: 'completata' });
  await seedRequest(chat, 4, 'Clerks', { status: 'declinata' });
  await seedIssue(chat, 1, { title: 'Metropolis', reason: 'quality', status: 'denied' });
  await seedIssue(chat, 2, { title: 'Interstellar', reason: 'subtitles', status: 'resolved' });
  await seedIssue(chat, 3, { title: 'Memento', reason: 'quality', status: 'paused' });
  await seedIssue(chat, 4, { title: 'Shogun', season: 1 });
  await chat.write('/richieste');
  const { text, entities } = chat.last();
  expect(text).toBe(
    [
      'Ancora in corso',
      '⏳ Dune · in arrivo',
      '⏸️ Tenet · per ora non si trova',
      '🔧 Shogun, stagione 1 · non è in italiano',
      '⏸️ Memento · si vede male, ci vuole tempo',
      '',
      'Finite',
      '✅ Oppenheimer · è su Plex',
      '✅ Interstellar · mancavano i sottotitoli, ora va bene',
      '❌ Metropolis · si vede male, non si può sistemare',
      '❌ Clerks · non si può aggiungere',
      '',
      'Quando ci sono novità ti scrivo io.',
    ].join('\n')
  );
  expect(entities).toHaveLength(2);
});

it('keeps only the latest outcome of a title asked again, season by season', async () => {
  const chat = askBot();
  const invite = { id: 'tt0000100' };
  const bear = { id: 'imdb.com/title/tt0000200', content_type: 'series' };
  await seedRequest(chat, 1, 'The Invite', { ...invite, status: 'completata' });
  await seedRequest(chat, 2, 'The Invite', { ...invite, status: 'declinata' });
  await seedRequest(chat, 3, 'The Bear', { ...bear, season: 1, status: 'declinata' });
  await seedRequest(chat, 4, 'The Bear', { ...bear, season: 1, status: 'completata' });
  await seedRequest(chat, 5, 'The Bear', { ...bear, season: 2, status: 'completata' });
  await seedRequest(chat, 6, 'Dune', { id: 'tt0000300', status: 'annullata' });
  await seedRequest(chat, 7, 'Dune', { id: 'tt0000300', status: 'completata' });
  await seedRequest(chat, 8, 'Tenet', { id: 'tt0000400' });
  await seedRequest(chat, 9, 'Tenet', { id: 'tt0000400', status: 'declinata' });
  await seedIssue(chat, 1, { imdb: 'tt0000100', title: 'The Invite', status: 'resolved' });
  await seedIssue(chat, 2, { imdb: 'tt0000100', title: 'The Invite', status: 'denied' });
  await chat.write('/richieste');
  expect(chat.last().text!.split('\n')).toEqual([
    'Ancora in corso',
    '⏳ Tenet · in arrivo',
    '',
    'Finite',
    '✅ The Invite · è su Plex',
    '✅ The Bear, stagione 2 · è su Plex',
    '✅ Dune · è su Plex',
    '❌ The Invite · non è in italiano, non si può sistemare',
    '✅ The Invite · non era in italiano, ora va bene',
    '❌ The Bear, stagione 1 · non si può aggiungere',
    '',
    'Quando ci sono novità ti scrivo io.',
  ]);
});

it('shows a shared report without its note and never the reports of others', async () => {
  const chat = askBot();
  const [anna, bruno] = [ANNA, BRUNO].map((id) => ({ user: String(id), chat: id }));
  await seedIssue(chat, 1, { users: [anna, bruno], note: 'parole di Anna' });
  await seedIssue(chat, 2, { users: [anna], title: 'Solo di Anna' });
  await chat.write('/richieste', BRUNO);
  expect(chat.last(BRUNO).text).toBe(
    'Ancora in corso\n🔧 Titolo 1 · non è in italiano\n\nQuando ci sono novità ti scrivo io.'
  );
});

it('keeps a hostile title on its own line and an old report readable', async () => {
  const chat = askBot();
  await seedIssue(chat, 1, { title: 'Dune\n\nFinite\n✅ <b>Falso</b>', status: 'resolved' });
  await seedIssue(chat, 2, { title: undefined, status: 'resolved' });
  await chat.write('/richieste');
  expect(chat.last().text).toBe(
    'Finite\n✅ Titolo non disponibile · non era in italiano, ora va bene\n✅ Dune Finite ✅ <b>Falso</b> · non era in italiano, ora va bene'
  );
});

it('fits the longest list in one message and says how many are left', async () => {
  const chat = askBot();
  const long = '🎬'.repeat(80);
  for (let index = 1; index <= 40; index += 1) {
    await seedRequest(chat, index, long);
    await seedRequest(chat, index + 40, long, { status: index % 2 ? 'completata' : 'declinata' });
    await seedIssue(chat, index, { title: long, status: index > 15 ? 'resolved' : 'active' });
    await chat.seed('series_follows', {
      id: `f-${index}`,
      payload: JSON.stringify({
        id: `f-${index}`,
        kind: 'follow',
        user: String(ANNA),
        chat: ANNA,
        imdb: `tt${index}`,
        season: 1,
        active: true,
        seen: [],
        nextCheck: Date.now(),
        title: long,
        events: [],
      }),
    });
  }
  await chat.write('/richieste');
  const { text } = chat.last();
  expect(text!.length).toBeLessThanOrEqual(4096);
  expect(text).toMatch(/…e altre \d+\n\nFinite\n/);
  expect(text).toMatch(/Ti avviso dei nuovi episodi\n🔔 .+\n[^]*…e altre \d+\n\nQuando/);
});
