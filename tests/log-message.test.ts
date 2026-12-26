import { requestKeyFromLog } from '../src/bot/log-message';
import { requestCard } from '../src/bot/request-log-view';
import { goalsCell, type EpisodeGoal } from '../src/domain/episode-goals';
import type { RequestRecord } from '../src/domain/request';
import { makeGoal } from './support/tv-admin';

const film: RequestRecord = {
  id: 'imdb.com/title/tt0903747',
  title: 'Titolo_di *prova*',
  year: '2026',
  content_type: 'movie',
  madeby: 'alice',
  users: '7',
  timestamp: '2026-12-01T00:00:00Z',
  status: '',
};
const season = (goals: EpisodeGoal[], extra: Partial<RequestRecord> = {}): RequestRecord => ({
  ...film,
  title: 'Serie',
  season: 4,
  content_type: 'series',
  users: '7&8&9',
  episode_goals: goalsCell(goals),
  ...extra,
});
const closed = (status: RequestRecord['status'], extra = {}) =>
  requestCard({ ...film, status, ...extra });
const hundred = (start: number) => Array.from({ length: 100 }, (_, n) => start + n * 2);
const url = 'https://www.imdb.com/it/title/tt0903747/';

it('opens with the linked title and never formats it', () => {
  const card = requestCard(film);
  expect(card.text).toBe('🎬 Titolo_di *prova* (2026)\nChiesto da @alice\n\n📨 Nuova');
  expect(card.entities).toEqual([
    { type: 'bold', offset: 3, length: 17 },
    { type: 'text_link', offset: 3, length: 17, url },
  ]);
  expect(card.link_preview_options).toEqual({ url, prefer_small_media: true });
});

it('keeps the title when the request is closed', () => {
  expect(closed('completata').text).toBe(
    '✅ Titolo_di *prova* (2026)\nAggiunto · chiesto da @alice'
  );
  expect(closed('declinata').text).toContain('Rifiutato · chiesto da @alice');
  expect(closed('annullata').text).toContain('🚫 Titolo_di *prova* (2026)\nAnnullato da chi');
  expect(closed('completata').link_preview_options).toEqual({ is_disabled: true });
  // Le richieste importate possono non avere il titolo: lo dice l'anteprima.
  const untitled = closed('completata', { title: undefined });
  expect(untitled.text).toContain('Scheda IMDb tt0903747');
  expect(untitled.link_preview_options).toMatchObject({ url });
});

it('writes equal needs once and counts people only when needs differ', () => {
  const ten = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  const same = season([makeGoal('7', ten), makeGoal('8', ten), makeGoal('9', ten)], {
    log_coverage: 'E01–E08, E10',
  });
  expect(requestCard(same).text).toBe(
    '📺 Serie (2026) · stagione 4\nChiesta da @alice e altre 2 persone\n\nDa aggiungere, episodi 1-10 in italiano\nSu Plex ci sono gli episodi 1-8, 10\n\n📨 Nuova'
  );
  const mixed = season([
    { ...makeGoal('7', [1, 2, 3]), satisfied: [1] },
    makeGoal('8', [2], 'any'),
    makeGoal('9', []),
  ]);
  expect(requestCard(mixed).text).toContain(
    'Da aggiungere, episodi 2-3 in italiano, già aggiunti 1 · 1 persona\nDa aggiungere, episodio 2 in qualsiasi lingua · 1 persona\nDa aggiungere, la stagione in italiano (episodi non precisati) · 1 persona'
  );
});

it('says when a season was only partly refused', () => {
  const goals = [
    { ...makeGoal('7', [1]), status: 'satisfied' as const, satisfied: [1] },
    { ...makeGoal('8', [2]), status: 'denied' as const },
  ];
  expect(requestCard(season(goals, { status: 'declinata' })).text).toContain('Rifiutata in parte');
});

it('stays within a Telegram message with many long needs', () => {
  const goals = Array.from({ length: 12 }, (_, n) => makeGoal(String(n + 1), hundred(n + 1)));
  const card = requestCard(season(goals, { title: 'x'.repeat(5000) }));
  expect(card.text.length).toBeLessThan(4096);
  expect(card.text).toContain('100 episodi');
});

it('reads the key of a card in the old format', () => {
  const old = 'Creatore: @alice\nRichiede: https://www.imdb.com/it/title/tt0903747/';
  expect(requestKeyFromLog(`${old}\nStagione: S03`)).toEqual({
    id: 'imdb.com/title/tt0903747',
    season: 3,
  });
  expect(requestKeyFromLog(old)).toEqual({ id: 'imdb.com/title/tt0903747' });
  expect(requestKeyFromLog('nessun link')).toBeUndefined();
});
