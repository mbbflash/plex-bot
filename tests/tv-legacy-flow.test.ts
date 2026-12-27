import { goalsFromCell, newGoal } from '../src/domain/episode-goals';
import { createTvContext } from '../src/bot/tv-common';
import { tryDeliverRequestLog } from '../src/bot/request-log-delivery';
import { registerTvGoal } from '../src/bot/tv-request';
import { reconcileTvRequest } from '../src/bot/tv-progress';
import { handleTvAdminCallback } from '../src/bot/handlers/tv-admin-handler';
import { callbackData, library, IMDB, query } from './support/present-series';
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
const join = async (h: ReturnType<typeof tvHarness>, episodes = [7, 8]) => {
  const context = createTvContext(7, { chat: 10, imdb: IMDB, season: 3 });
  const row = await registerTvGoal(h.deps, {
    title: {},
    context,
    season: 3,
    goal: goal('7', episodes),
    availability: present([1]),
    username: 'alice',
  });
  await tryDeliverRequestLog(row!, h.deps);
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
  await join(h, [7]);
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
  await handleTvAdminCallback(
    {
      ...admin,
      data: `ta:${attest.id}:confirm`,
    },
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
  await join(h);
  let row = (await h.store.getRow({
    request_id: legacy.request_id,
  }))!;
  const press = (data: string) =>
    handleTvAdminCallback(
      {
        ...query(data),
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
  await press(`tg:${row.request_id}:deny`);
  const [yes] = callbackData(h.methods.editMessageText.mock.calls.at(-1)![3]);
  expect((await h.store.getRow({ request_id: legacy.request_id }))!.status).not.toBe('declinata');
  await press(yes);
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
