import { acceptedSeasonIntents, parseSeasonContext } from '../src/domain/season-intent';

it('fails closed on malformed durable intentions and contexts', () => {
  expect(() => acceptedSeasonIntents('{broken')).toThrow();
  expect(() => acceptedSeasonIntents('[{}]')).toThrow();
  expect(() => parseSeasonContext(JSON.stringify({ intent: { kind: 'guessed' } }))).toThrow();
});
