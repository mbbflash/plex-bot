import { deny, stall, success } from '../src/bot/templates';

it.each([stall, success, deny])('uses the Italian IMDb URL in request notifications', (build) => {
  const message = build('imdb.com/title/tt0133093');

  expect(message).toContain('https://www.imdb.com/it/title/tt0133093/');
  expect(message).not.toContain('(imdb.com/title/');
});
