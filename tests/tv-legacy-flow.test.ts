import type { Message } from 'grammy/types';
import { goalsFromCell, newGoal } from '../src/domain/episode-goals';
import { createTvContext } from '../src/bot/tv-common';
import { confirmTvRequest } from '../src/bot/tv-request';
import { reconcileTvRequest } from '../src/bot/tv-progress';
import { handleTvAdminCallback, handleTvAdminReply } from '../src/bot/handlers/tv-admin-handler';
import { library, IMDB, query } from './support/present-series';
import { tvHarness } from './support/tv-flow';
const goal = (user = '7', episodes = [7, 8], language: 'it' | 'any' = 'any') =>
  newGoal({
    user,
    chat: 10,
    episodes,
    language,
    generic: false,
    source: 'manual',
    observedAt: new Date().toISOString(),
  });
const context = (user = 7, episodes = [7, 8]) => {
  const ctx = createTvContext(user, {
    chat: 10,
    imdb: IMDB,
    season: 3,
  });
  ctx.goals = [
    {
      season: 3,
      goal: goal(String(user), episodes),
    },
  ];
  return ctx;
};
const present = (episodes: number[]) => ({
  status: 'present' as const,
  entries: [
    library('tv', {
      3: episodes,
    }),
  ],
});
it('preserves legacy scope during a v2 join until separate explicit verification', async () => {
  const h = tvHarness();
  const legacy = {
    request_id: '00000000-0000-4000-8000-000000000001',
    id: IMDB,
    season: 3,
    madeby: 'old',
    users: '8',
    timestamp: new Date().toISOString(),
  };
  await h.store.saveRequest(legacy);
  await confirmTvRequest(h.deps, context(7, [7]), 'alice');
  let row = (await h.store.getRow({
    request_id: legacy.request_id,
  }))!;
  expect(row.legacy_verification).toBe('pending');
  row = await reconcileTvRequest(h.deps, row, present([7]));
  expect(row.status).toBe('');
  expect(goalsFromCell(row.episode_goals)).toHaveLength(1);
  const admin = {
    ...query(`tg:${row.request_id}:legacy`),
    message: {
      message_id: Number(row.msg_id),
      date: 1,
      chat: {
        id: -100,
        type: 'supergroup' as const,
        title: 'Admin',
      },
    },
  };
  await handleTvAdminCallback(admin, h.deps);
  const attest = h.contexts().find((item) => item.goalIndex === -1)!;
  await handleTvAdminReply(
    {
      from: admin.from,
      chat: {
        id: -100,
        type: 'supergroup',
      },
      text: 'VERIFICATA',
      reply_to_message: {
        from: {
          is_bot: true,
        },
        text: `Rif. scelta ${attest.id}`,
      },
    } as Message,
    h.deps
  );
  row = (await h.store.getRow({
    request_id: legacy.request_id,
  }))!;
  expect(row.status).toBe('completata');
  expect(row.legacy_verification).toBe('verified');
});
it('allows the new admin decline action to close inherited legacy scope with a negative outcome', async () => {
  const h = tvHarness();
  const legacy = {
    request_id: '00000000-0000-4000-8000-000000000002',
    id: IMDB,
    season: 3,
    madeby: 'old',
    users: '8',
    timestamp: new Date().toISOString(),
  };
  await h.store.saveRequest(legacy);
  await confirmTvRequest(h.deps, context(), 'alice');
  let row = (await h.store.getRow({
    request_id: legacy.request_id,
  }))!;
  await handleTvAdminCallback(
    {
      ...query(`tg:${row.request_id}:deny`),
      message: {
        message_id: Number(row.msg_id),
        date: 1,
        chat: {
          id: -100,
          type: 'supergroup',
          title: 'Admin',
        },
      },
    },
    h.deps
  );
  row = (await h.store.getRow({
    request_id: legacy.request_id,
  }))!;
  expect(row.status).toBe('declinata');
  expect(row.legacy_verification).toBe('denied');
  expect(
    JSON.parse(row.episode_events!).some((event: { text: string }) =>
      event.text.includes('precedente è stato rifiutato')
    )
  ).toBe(true);
});
