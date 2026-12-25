import { deny, seasonPrompt, stall, success } from '../src/bot/templates';

it('uses the Italian IMDb URL in the season prompt', () => {
  const message = seasonPrompt('tt7654321');

  expect(message).toContain('https://www.imdb.com/it/title/tt7654321/');
  expect(message).not.toContain('per imdb.com/title/tt7654321');
});

it.each([stall, success, deny])('uses the Italian IMDb URL in request notifications', (build) => {
  const message = build('imdb.com/title/tt0133093');

  expect(message).toContain('https://www.imdb.com/it/title/tt0133093/');
  expect(message).not.toContain('(imdb.com/title/');
});

it('no longer invites the user to type /start in the completion notification', () => {
  const message = success('imdb.com/title/tt0133093');

  expect(message).not.toContain('/start');
  expect(message).not.toContain('/dona');
});

it('mentions donations only when they are configured', () => {
  expect(success('imdb.com/title/tt0133093', undefined, true)).toContain('/dona');
});
