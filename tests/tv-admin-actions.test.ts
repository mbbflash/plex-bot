import { goalsCell, goalsFromCell } from '../src/domain/episode-goals';
import { parseTvState } from '../src/domain/tv-state';
import { requestCard } from '../src/bot/request-log-view';
import { adminKeyboard } from '../src/bot/admin-actions';
import { saveTvState } from '../src/bot/tv-common';
import { handleTvAdminCallback } from '../src/bot/handlers/tv-admin-handler';
import { makeGoal, setup } from './support/tv-admin';
import { callbackData, labels, query, range } from './support/present-series';

it('completes a generic Italian season from channel buttons, with explicit consent and no text replies', async () => {
  const observedAt = '2026-10-08T20:44:42.830Z';
  const h = await setup([makeGoal()], { log_observed_at: observedAt });
  const log = requestCard(await h.row()).text;
  expect(log).toContain('episodi non precisati');
  expect(log).not.toMatch(/Episodi selezionati|stagione non verificata|active|audio it ·/);
  expect(labels(adminKeyboard(await h.row()))).toEqual([
    '✅ Aggiunta tutta',
    '🔄 Controlla Plex',
    '⏸ In attesa',
    '❌ Rifiuta',
  ]);
  await h.click('all');
  expect(h.panel()[1]).toBe(4321);
  expect(h.panel()[2]).toContain('audio italiano');
  expect((await h.row()).status).toBe('');
  expect(h.methods.sendMessage).not.toHaveBeenCalled();
  const confirm = `ta:${h.context().id}:confirm`;
  await h.click(confirm);
  const row = await h.row();
  expect(row.status).toBe('completata');
  expect(row.log_observed_at).toBe(observedAt);
  expect(goalsFromCell(row.episode_goals)[0]).toMatchObject({
    generic: true,
    episodes: [],
    status: 'satisfied',
  });
  expect(h.methods.sendMessage).toHaveBeenCalledWith(
    7,
    expect.stringContaining('disponibile'),
    expect.anything()
  );
  expect(h.methods.sendMessage.mock.calls.some((call) => Number(call[0]) === -100)).toBe(false);
  const events = row.episode_events;
  const sends = h.methods.sendMessage.mock.calls.length;
  await h.click(confirm);
  expect((await h.row()).episode_events).toBe(events);
  expect(h.methods.sendMessage).toHaveBeenCalledTimes(sends);
});

it('updates only selected episodes and requester, then permits completion of the remaining requests', async () => {
  const h = await setup([makeGoal('7', [7]), makeGoal('8', [7, 8])]);
  await h.click('pick');
  expect(labels(h.panel()[3])).toContain('Indietro');
  await h.click('1');
  const prefix = `ta:${h.context().id}:`;
  expect(callbackData(h.panel()[3])).not.toContain(`${prefix}confirm`);
  await h.click(`${prefix}confirm`);
  expect(goalsFromCell((await h.row()).episode_goals)[1].satisfied).toEqual([]);
  await h.click(`${prefix}toggle:7`, { id: 'same-toggle' });
  await h.click(`${prefix}toggle:7`, { id: 'same-toggle' });
  expect(h.context().selectedEpisodes).toEqual([7]);
  await h.click(`${prefix}confirm`);
  expect(goalsFromCell((await h.row()).episode_goals)).toMatchObject([
    { satisfied: [], status: 'active' },
    { satisfied: [7], status: 'active' },
  ]);
  expect((await h.row()).status).toBe('');
  const sends = h.methods.sendMessage.mock.calls.length;
  await h.click(`${prefix}confirm`);
  expect(h.methods.sendMessage).toHaveBeenCalledTimes(sends);
  await h.click('all');
  await h.click(`ta:${h.context().id}:confirm`);
  expect((await h.row()).status).toBe('completata');
  expect(goalsFromCell((await h.row()).episode_goals).every((g) => g.status === 'satisfied')).toBe(
    true
  );
});

it('paginates a 200 episode request, persists selection across pages and keeps callback sizes valid', async () => {
  const h = await setup([makeGoal('7', range(1, 200))]);
  await h.click('0');
  const prefix = `ta:${h.context().id}:`;
  await h.click(`${prefix}toggle:1`);
  await h.click(`${prefix}page:16`);
  expect(labels(h.panel()[3])).toContain('E200');
  await h.click(`${prefix}toggle:200`);
  await h.click(`${prefix}toggle:999`);
  await h.click(`${prefix}page:0`);
  expect(h.context().selectedEpisodes).toEqual([1, 200]);
  expect(labels(h.panel()[3])).toContain('✅ E01');
  for (const call of h.methods.editMessageText.mock.calls) {
    expect(String(call[2]).length).toBeLessThanOrEqual(4096);
    for (const data of callbackData(call[3])) {
      expect(Buffer.byteLength(data)).toBeLessThanOrEqual(64);
    }
  }
  await h.click(`${prefix}confirm`);
  expect(goalsFromCell((await h.row()).episode_goals)[0].satisfied).toEqual([1, 200]);
});

it('maps old generic goal callbacks to a button confirmation', async () => {
  const h = await setup();
  await h.click('pick');
  await h.click('0');
  expect(h.panel()[2]).toContain('episodi non specificati');
  await h.click(`ta:${h.context().id}:confirm`);
  expect((await h.row()).status).toBe('completata');
  expect(h.methods.sendMessage.mock.calls.some((call) => Number(call[0]) === -100)).toBe(false);
});

it('includes pending legacy scope in an all confirmation and preserves denied goals', async () => {
  const denied = { ...makeGoal('8', [8]), status: 'denied' as const };
  const h = await setup([makeGoal('7', [7]), denied], {
    legacy_verification: 'pending',
    users: '7&8&9',
  });
  await h.click('all');
  expect(h.panel()[2]).toContain('Richiesta precedente');
  await h.click(`ta:${h.context().id}:confirm`);
  const row = await h.row();
  expect(row.legacy_verification).toBe('verified');
  expect(row.status).toBe('declinata');
  expect(goalsFromCell(row.episode_goals)[1].status).toBe('denied');
  expect(h.methods.sendMessage).toHaveBeenCalledWith(
    9,
    expect.stringContaining('precedente'),
    expect.anything()
  );
});

it('does not override a declined legacy scope during all completion', async () => {
  const h = await setup([makeGoal()], { legacy_verification: 'denied' });
  await h.click('all');
  expect(h.panel()[2]).not.toContain('Richiesta precedente');
  await h.click(`ta:${h.context().id}:confirm`);
  expect((await h.row()).legacy_verification).toBe('denied');
  expect((await h.row()).status).toBe('declinata');
});

it('rejects a confirmation after another requester expands the request', async () => {
  const h = await setup([makeGoal('7', [7])]);
  await h.click('all');
  const token = h.context().id;
  const row = await h.row();
  await h.store.updateRequest(row, {
    episode_goals: goalsCell([...goalsFromCell(row.episode_goals), makeGoal('8', [8])]),
    users: '7&8',
  });
  await h.click(`ta:${token}:confirm`);
  expect(goalsFromCell((await h.row()).episode_goals).every((g) => g.status === 'active')).toBe(
    true
  );
  expect(h.panel()[2]).toContain('richiesta è cambiata');
  expect(h.context().consumed).toBe(true);
});

it.each(['foreign', 'expired', 'replaced', 'nonadmin', 'disabled'])(
  'rejects a %s confirmation',
  async (reason) => {
    const h = await setup();
    await h.click('all');
    const ctx = h.context();
    if (reason === 'expired') {
      ctx.expiresAt = 0;
      await saveTvState(h.deps, 'series_request_batches', ctx);
    }
    if (reason === 'replaced') {
      await h.store.updateRequest(await h.row(), { msg_id: '999' });
    }
    if (reason === 'nonadmin') {
      h.methods.getChatMember.mockResolvedValue({ status: 'member' });
    }
    if (reason === 'disabled') {
      h.deps.tvFlowEnabled = false;
    }
    // The router resolves its own dependency object; call the TV handler to test the runtime flag.
    const overrides =
      reason === 'foreign' ? { from: { id: 8, is_bot: false, first_name: 'Other' } } : {};
    if (reason === 'disabled') {
      await handleTvAdminCallback(
        {
          ...query(`ta:${ctx.id}:confirm`),
          message: {
            message_id: 4321,
            date: 1,
            chat: { id: -100, type: 'channel', title: 'Admin' },
          },
        },
        h.deps
      );
    } else {
      await h.click(`ta:${ctx.id}:confirm`, overrides);
    }
    expect(goalsFromCell((await h.row()).episode_goals)[0].status).toBe('active');
    expect(h.methods.sendMessage).not.toHaveBeenCalled();
  }
);

it('cancels without changing requests and rejects malformed persisted selections', async () => {
  const h = await setup([makeGoal('7', [7, 8])]);
  await h.click('0');
  const ctx = h.context();
  expect(() => parseTvState(JSON.stringify({ ...ctx, selectedEpisodes: [999] }))).toThrow();
  expect(() => parseTvState(JSON.stringify({ ...ctx, adminScope: 'invalid' }))).toThrow();
  await h.click(`ta:${ctx.id}:back`);
  expect(h.context().consumed).toBe(true);
  expect(labels(h.panel()[3])).toContain('✅ Aggiunta tutta');
  expect(goalsFromCell((await h.row()).episode_goals)[0].satisfied).toEqual([]);
});

it('keeps a persisted episode selection when Telegram fails before showing it', async () => {
  const h = await setup([makeGoal('7', [7, 8])]);
  await h.click('0');
  const token = h.context().id;
  const log = jest.spyOn(console, 'error').mockImplementation(() => {});
  h.methods.editMessageText.mockRejectedValueOnce(new Error('Telegram unavailable'));
  await expect(h.click(`ta:${token}:toggle:7`, { id: 'toggle-retry' })).rejects.toThrow();
  await h.click(`ta:${token}:toggle:7`, { id: 'toggle-retry' });
  expect(h.context().selectedEpisodes).toEqual([7]);
  expect(h.methods.sendMessage).not.toHaveBeenCalled();
  log.mockRestore();
});

it('does not duplicate progress events if consuming the context fails after the row write', async () => {
  const h = await setup([makeGoal('7', [7, 8])]);
  await h.click('0');
  const token = h.context().id;
  await h.click(`ta:${token}:toggle:7`);
  const log = jest.spyOn(console, 'error').mockImplementation(() => {});
  jest.mocked(h.store.putTvState!).mockRejectedValueOnce(new Error('Sheets context unavailable'));
  await expect(h.click(`ta:${token}:confirm`)).rejects.toThrow();
  const beforeRetry = (await h.row()).episode_events;
  await h.click(`ta:${token}:confirm`);
  expect(goalsFromCell((await h.row()).episode_goals)[0].satisfied).toEqual([7]);
  expect((await h.row()).episode_events).toBe(beforeRetry);
  expect(h.panel()[2]).toContain('richiesta è cambiata');
  log.mockRestore();
});
