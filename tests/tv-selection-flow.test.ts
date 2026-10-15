import { goalsFromCell, newGoal } from '../src/domain/episode-goals';
import { createTvContext, saveTvState } from '../src/bot/tv-common';
import { confirmTvRequest } from '../src/bot/tv-request';
import { reconcileTvRequest } from '../src/bot/tv-progress';
import { library, IMDB, labels, query } from './support/present-series';
import { tvHarness } from './support/tv-flow';
import type { Message } from 'grammy/types';

import { handleTvAdminCallback, handleTvAdminReply } from '../src/bot/handlers/tv-admin-handler';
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
it('requires selective Italian attestation and ignores a replaced admin panel', async () => {
  const h = tvHarness(),
    ctx = context();
  ctx.goals[0].goal.language = 'it';
  await confirmTvRequest(h.deps, ctx, 'alice');
  let row = (await h.store.getRow({
    request_id: h.records[0].request_id,
  }))!;
  await reconcileTvRequest(h.deps, row, present([7, 8]));
  expect(goalsFromCell(row.episode_goals)[0].satisfied).toEqual([]);
  const admin = {
    ...query(`tg:${row.request_id}:0`),
    message: {
      ...query('').message!,
      chat: {
        id: -100,
        type: 'supergroup' as const,
        title: 'Admin',
      },
      message_id: Number(row.msg_id),
    },
  };
  await handleTvAdminCallback(
    {
      ...admin,
      message: {
        ...admin.message,
        message_id: 999,
      },
    },
    h.deps
  );
  expect(h.contexts().filter((item) => item.mode === 'admin-attest')).toHaveLength(0);
  await handleTvAdminCallback(admin, h.deps);
  const attest = h.contexts().find((item) => item.mode === 'admin-attest')!;
  // Previously issued text prompts remain usable; newly created contexts use buttons.
  delete attest.adminAction;
  delete attest.adminScope;
  await saveTvState(h.deps, 'series_request_batches', attest);
  await handleTvAdminReply(
    {
      from: admin.from,
      chat: {
        id: -100,
        type: 'supergroup',
      },
      text: '7',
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
    request_id: row.request_id,
  }))!;
  expect(goalsFromCell(row.episode_goals)[0]).toMatchObject({
    satisfied: [7],
    status: 'active',
  });
  expect(row.status).not.toBe('completata');
});
it('rejects foreign and expired callbacks while retaining manual offline fallback', async () => {
  const h = tvHarness();
  h.catalog.season.mockResolvedValue(undefined as never);
  await h.click(`tv:update:${IMDB}:3`);
  expect(labels(h.methods.editMessageText.mock.calls.at(-1)![3])).toContain('Scegli episodi');
  await h.click(`tv:episodes:${IMDB}:3`);
  let ctx = h.contexts().at(-1)!;
  await h.click(`tc:${ctx.id}`, 8);
  expect(h.records).toHaveLength(0);
  await h.messageHandler({
    from: {
      id: 7,
      is_bot: false,
      username: 'alice',
    },
    chat: {
      id: 10,
      type: 'private',
    },
    text: '7-8',
    reply_to_message: {
      from: {
        is_bot: true,
      },
      text: `Rif. scelta ${ctx.id}`,
    },
  } as Message);
  ctx = h.contexts().at(-1)!;
  expect(ctx.goals[0].goal.episodes).toEqual([7, 8]);
  ctx.expiresAt = 0;
  await saveTvState(h.deps, 'series_request_batches', ctx);
  await h.click(`tc:${ctx.id}`);
  expect(h.records).toHaveLength(0);
});
it('handles invalid manual input without writing and accepts explicitly chosen future episodes', async () => {
  const h = tvHarness();
  await h.click(`tv:episodes:${IMDB}:3`);
  const ctx = h.contexts().at(-1)!;
  const reply = (text: string) =>
    h.messageHandler({
      from: {
        id: 7,
        is_bot: false,
        username: 'alice',
      },
      chat: {
        id: 10,
        type: 'private',
      },
      text,
      reply_to_message: {
        from: {
          is_bot: true,
        },
        text: `Rif. scelta ${ctx.id}`,
      },
    } as Message);
  await reply('8-7');
  expect(h.records).toHaveLength(0);
  expect(h.contexts().at(-1)!.mode).toBe('episodes');
  await reply('9-10');
  expect(h.contexts().at(-1)!.notice).toContain('futuri');
  expect(h.contexts().at(-1)!.goals[0].goal.episodes).toEqual([9, 10]);
});
