import type { Bot } from 'grammy';
import type { Message, User } from 'grammy/types';
import { parseAskAction } from '../src/bot/ask/card';
import { exercise, plan, steps, updateOf, waitReport } from '../scripts/staging-exercise';
import { verdict } from '../scripts/staging-trial';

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

const timing = (ms: number, idle = false, ok = true) => ({ name: 'apertura', idle, ms, ok });

it('reports how long a person waits, separating cold starts', () => {
  expect(waitReport([timing(900, true), timing(100), timing(300), timing(200)])).toEqual([
    { operazione: 'apertura, a freddo', volte: 1, 'mediana ms': 900, 'massimo ms': 900 },
    { operazione: 'apertura', volte: 3, 'mediana ms': 200, 'massimo ms': 300 },
  ]);
});

const api = {
  getChatAdministrators: async () => [{ status: 'creator', user: { id: 7, first_name: 'Prova' } }],
  sendMessage: async () => ({ message_id: 5, chat: { id: 7, type: 'private' } }),
  editMessageText: jest.fn(async () => true),
};
const unload = jest.fn(async () => {});
const tryBot = (answer: () => Promise<Response>) => {
  jest.spyOn(globalThis, 'fetch').mockImplementation(answer);
  const config = { logChannel: '-100', webhookSecret: 'secret' };
  return exercise({ api } as unknown as Bot, config, 'https://bot.test', { unload, pauseMs: 0 });
};
afterEach(() => jest.restoreAllMocks());

it('uses the bot like a person, the last time after it was unloaded', async () => {
  const timings = await tryBot(async () => new Response('{}'));
  expect(timings).toHaveLength(plan.length);
  expect(timings.every(({ ok }) => ok)).toBe(true);
  expect(unload).toHaveBeenCalledTimes(1);
  expect(api.editMessageText).toHaveBeenLastCalledWith(7, 5, 'Prova automatica conclusa.');
});

it('stops early when the bot keeps failing or does not answer', async () => {
  expect(await tryBot(async () => new Response('', { status: 500 }))).toHaveLength(3);
  expect(await tryBot(() => Promise.reject(new Error('offline')))).toHaveLength(3);
});

const good = plan.map(({ idle }) => timing(100, idle));
const failed = [...good.slice(1), timing(1, false, false)];
const clean = { executions: 40, errors: 0, complete: true };
const base = { timings: good, logs: clean, plex: true as boolean | undefined, passed: true };
it.each([
  ['everything works', { ...base, text: 'Plex rispondeva' }],
  ['Plex is off', { ...base, plex: false, text: 'con Plex spento' }],
  ['Plex is not configured', { ...base, plex: undefined, text: 'Prova superata' }],
  ['an operation fails', { ...base, timings: failed, passed: false, text: '18 su 19' }],
  ['it stops early', { ...base, timings: good.slice(0, 3), passed: false, text: '3 su 19' }],
  [
    'it fails, Plex off',
    { ...base, timings: failed, plex: false, passed: false, text: 'Anche Plex' },
  ],
  ['logs have errors', { ...base, logs: { ...clean, errors: 1 }, passed: false, text: '1 su 40' }],
  [
    'logs are missing',
    { ...base, logs: { ...clean, complete: false }, passed: false, text: 'non letti' },
  ],
])('judges the trial when %s', (_, { timings, logs, plex, passed, text }) => {
  const result = verdict(timings, logs, plex);
  expect(result.passed).toBe(passed);
  expect(result.lines.join('\n')).toContain(text);
  // Il riepilogo è pubblico: niente titoli né codici.
  expect(result.lines.join('\n')).not.toMatch(/Inception|Breaking|tt\d/);
});
