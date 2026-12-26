import { createCallbackQueryHandler } from '../src/bot/handlers/callback-query-handler';
import {
  acceptedSeasonIntents,
  mergeSeasonIntent,
  seasonAction,
  seasonIntent,
} from '../src/domain/season-intent';
import { requestCard } from '../src/bot/request-log-view';
import {
  buildApi,
  buildStore,
  callbackData,
  IMDB,
  library,
  plexWith,
  query,
  range,
  selectSeason,
  LOG_CHANNEL,
} from './support/present-series';

const fixture = (episodes: number[] = [1, 2, 3, 5]) => {
  const store = buildStore();
  const { api, methods } = buildApi();
  const plex = plexWith(library('a', { 1: episodes }));
  const dependencies = { api, store, plex, logChannel: LOG_CHANNEL };
  return { store, methods, plex, dependencies, handler: createCallbackQueryHandler(dependencies) };
};

it('persists the context before publishing and recovers it in another handler', async () => {
  const f = fixture();
  const selection = await selectSeason(f.handler, f.methods, 1);
  expect(jest.mocked(f.store.saveSeasonContexts!).mock.invocationCallOrder[0]).toBeLessThan(
    f.methods.editMessageText.mock.invocationCallOrder[0]
  );
  await createCallbackQueryHandler(f.dependencies)(selection);
  const saved = f.store.saveRequest.mock.calls[0][0];
  expect(acceptedSeasonIntents(saved.season_intents)[0].intent.missing).toEqual([4]);
  expect(saved.action_ids).toContain(seasonAction(selection.data!.slice(3)));
  expect(requestCard(saved).text).toContain('episodi mancanti: E04');
});

it('does not publish an actionable card when persistence fails', async () => {
  const f = fixture();
  jest.mocked(f.store.saveSeasonContexts!).mockRejectedValueOnce(new Error('Sheets unavailable'));
  await expect(f.handler(query(`ss:${IMDB}:1`))).rejects.toThrow('Sheets unavailable');
  expect(f.methods.editMessageText).not.toHaveBeenCalled();
  expect(f.methods.answerCallbackQuery).toHaveBeenLastCalledWith('query-1', {
    text: expect.stringContaining('Non sono riuscito a completare questa azione.'),
    show_alert: true,
  });
  expect(f.methods.sendMessage).not.toHaveBeenCalled();
});

it.each([
  [[1, 2, 3, 5], range(1, 5), 'già su Plex'],
  [[1, 2, 3, 5, 7], [1, 2, 3, 4, 5, 7], 'disponibilità è cambiata'],
  [range(1, 7), range(1, 8), 'disponibilità è cambiata'],
  [[1, 3], [1, 3, 5], 'disponibilità è cambiata'],
])('never silently replaces a changed choice', async (before, after, feedback) => {
  const f = fixture(before as number[]);
  const selection = await selectSeason(f.handler, f.methods, 1);
  f.plex.find.mockResolvedValue({
    status: 'present',
    entries: [library('b', { 1: after as number[] })],
  });
  await f.handler(selection);
  expect(f.store.saveRequest).not.toHaveBeenCalled();
  expect(f.store.addUser).not.toHaveBeenCalled();
  expect(
    f.methods.sendMessage.mock.calls.some((call) => call[1]?.includes(feedback as string))
  ).toBe(true);
});

it('forwards the original exact need with a warning when Plex becomes unknown', async () => {
  const f = fixture();
  const selection = await selectSeason(f.handler, f.methods, 1);
  f.plex.find.mockResolvedValue({ status: 'unknown', reason: 'timeout' });
  await f.handler(selection);
  const saved = f.store.saveRequest.mock.calls[0][0];
  expect(requestCard(saved).text).toContain('episodi mancanti: E04');
  expect(saved.log_coverage).toContain('Non riesco a verificare');
  expect(f.methods.sendMessage.mock.calls.some((call) => call[1]?.includes('verifica'))).toBe(true);
});

it('rejects missing, expired and wrong-chat contexts without touching requests', async () => {
  const f = fixture();
  const selection = await selectSeason(f.handler, f.methods, 1);
  const context = await f.store.getSeasonContext!(selection.data!.slice(3));
  await f.handler({
    ...selection,
    message: { ...selection.message!, chat: { id: 11, type: 'private', first_name: 'User' } },
  });
  context!.expiresAt = Date.now() - 1;
  await f.handler(selection);
  await f.handler(query('sr:00000000-0000-4000-a000-000000000000'));
  expect(f.store.saveRequest).not.toHaveBeenCalled();
  expect(f.store.addUser).not.toHaveBeenCalled();
});

it('consumed tokens do not reopen closed instances even with a new callback id', async () => {
  const f = fixture();
  const selection = await selectSeason(f.handler, f.methods, 1);
  await f.handler(selection);
  const row = await f.store.getRow({ action_id: seasonAction(selection.data!.slice(3)) });
  await f.store.updateRequest(row!, { status: 'completata' });
  await f.handler({ ...selection, id: 'redelivery-new-id' });
  expect(f.store.saveRequest).toHaveBeenCalledTimes(1);
  expect(f.methods.sendMessage.mock.calls.at(-1)?.[1]).toContain('già chiusa');
});

it('replays a registered token without rereading Plex or losing the accepted need', async () => {
  const f = fixture();
  const selection = await selectSeason(f.handler, f.methods, 1);
  await f.handler(selection);
  f.plex.find.mockClear();
  await f.handler({ ...selection, id: 'new-id' });
  expect(f.plex.find).not.toHaveBeenCalled();
  expect(f.store.saveRequest).toHaveBeenCalledTimes(1);
});

it('requires explicit widening consent, binds the instance and retains both needs', async () => {
  const f = fixture(range(1, 9));
  const old = seasonIntent(IMDB, 1, { status: 'present', entries: [library('a', { 1: [1, 3] })] });
  const row = {
    request_id: 'existing',
    id: IMDB,
    season: 1,
    madeby: 'bob',
    users: '8',
    timestamp: '2026-10-01',
    season_intents: mergeSeasonIntent(undefined, old, '8'),
  };
  await f.store.saveRequest(row);
  f.store.saveRequest.mockClear();
  const selection = await selectSeason(f.handler, f.methods, 1);
  await f.handler(selection);
  expect(f.store.addUser).not.toHaveBeenCalled();
  const consentCall = f.methods.sendMessage.mock.calls.find((call) =>
    call[1]?.includes('Vuoi aggiungerla')
  )!;
  const consent = callbackData(consentCall[2])[0];
  const context = await f.store.getSeasonContext!(consent.slice(3));
  expect(context?.requestId).toBe('existing');
  expect(context?.originToken).toBe(selection.data!.slice(3));
  await f.handler(query('start:new'));
  expect(f.store.addUser).not.toHaveBeenCalled();
  await f.handler({ ...query(consent), id: 'explicit' });
  const saved = await f.store.getRow({ request_id: 'existing' });
  expect(acceptedSeasonIntents(saved!.season_intents).map((need) => need.intent.kind)).toEqual([
    'missing-episodes',
    'new-episodes',
  ]);
  expect(requestCard(saved!).text).toContain('episodi mancanti: E02');
  expect(requestCard(saved!).text).toContain('nuovi episodi dopo E09');
  expect(f.store.saveRequest).not.toHaveBeenCalled();
  await f.store.updateRequest(saved!, { status: 'completata' });
  await f.handler({ ...selection, id: 'old-button-after-closure' });
  expect(f.store.saveRequest).not.toHaveBeenCalled();
  expect(f.methods.sendMessage.mock.calls.at(-1)?.[1]).toContain('già chiusa');
});

it('does not apply widening consent after the selected instance closes', async () => {
  const f = fixture();
  const selection = await selectSeason(f.handler, f.methods, 1);
  const context = await f.store.getSeasonContext!(selection.data!.slice(3));
  context!.requestId = 'closed-instance';
  await f.store.saveRequest({
    request_id: 'closed-instance',
    id: IMDB,
    season: 1,
    madeby: 'bob',
    users: '8',
    timestamp: '2026-10-01',
    status: 'declinata',
  });
  f.store.saveRequest.mockClear();
  await f.handler(selection);
  expect(f.store.addUser).not.toHaveBeenCalled();
  expect(f.store.saveRequest).not.toHaveBeenCalled();
});
