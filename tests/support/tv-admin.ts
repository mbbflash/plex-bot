import type { CallbackQuery } from 'grammy/types';
import { goalsCell, newGoal } from '../../src/domain/episode-goals';
import type { RequestRecord } from '../../src/domain/request';
import { tvHarness } from './tv-flow';
import { IMDB, query } from './present-series';

export const makeGoal = (user = '7', episodes: number[] = [], language: 'it' | 'any' = 'it') =>
  newGoal({
    user,
    chat: Number(user),
    episodes,
    language,
    generic: !episodes.length,
    source: 'manual',
    observedAt: '2026-10-16T10:00:00.000Z',
  });
export const setup = async (goals = [makeGoal()], extra: Partial<RequestRecord> = {}) => {
  const h = tvHarness();
  await h.store.saveRequest({
    request_id: '00000000-0000-4000-8000-000000000001',
    id: IMDB,
    season: 3,
    title: 'Serie di prova',
    madeby: 'alice',
    users: goals.map((g) => g.user).join('&'),
    timestamp: '2026-10-16T10:00:00.000Z',
    episode_goals: goalsCell(goals),
    chat_id: '-100',
    msg_id: '4321',
    status: '',
    delivery_status: 'delivered',
    ...extra,
  });
  const row = () => h.store.getRow({ request_id: h.records[0].request_id }).then((r) => r!);
  let clickNumber = 0;
  const click = async (action: string, overrides: Partial<CallbackQuery> = {}) =>
    h.handler({
      ...query(action.startsWith('ta:') ? action : `tg:${h.records[0].request_id}:${action}`),
      id: `admin-${++clickNumber}`,
      message: { message_id: 4321, date: 1, chat: { id: -100, type: 'channel', title: 'Admin' } },
      ...overrides,
    });
  const context = () => h.contexts().at(-1)!;
  const panel = () => h.methods.editMessageText.mock.calls.at(-1)!;
  return { ...h, row, click, context, panel };
};
