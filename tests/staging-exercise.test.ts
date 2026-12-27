import type { Message, User } from 'grammy/types';
import { parseAskAction } from '../src/bot/ask/card';
import { steps, updateOf, waitReport } from '../scripts/staging-exercise';

it('simulates only operations the bot understands and cancels every request', () => {
  const owner: User = { id: 7, is_bot: false, first_name: 'Prova' };
  const card = { message_id: 5, chat: { id: 7, type: 'private' } } as Message;
  const actions = steps.flatMap((step) => {
    const { message, callback_query: query } = updateOf(step, owner, card, 1);
    if (message) {
      expect(message).toMatchObject({ from: owner, chat: { id: 7 }, text: step.text });
      return [];
    }
    expect(query?.message).toMatchObject({ message_id: 5, text: step.card });
    return [parseAskAction(query?.data)];
  });
  expect(actions.map((action) => action?.verb)).toEqual(['yes', 'undo', 'season', 'undo']);
});

const timing = (ms: number, idle = false) => ({ name: '/start', idle, ms });

it('reports how long a person waits, separating cold starts', () => {
  expect(waitReport([timing(900, true), timing(100), timing(300), timing(200)])).toEqual([
    { operazione: '/start, a freddo', volte: 1, 'mediana ms': 900, 'massimo ms': 900 },
    { operazione: '/start', volte: 3, 'mediana ms': 200, 'massimo ms': 300 },
  ]);
});
