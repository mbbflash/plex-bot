import { withDefaultDependencies } from '../../src/bot/dependencies';
import type { ResolvedDependencies } from '../../src/bot/types';
import { createCallbackQueryHandler } from '../../src/bot/handlers/callback-query-handler';
import { createMessageHandler } from '../../src/bot/handlers/message-handler';
import type { TvState, TvTable, TvContext } from '../../src/domain/tv-state';
import type { RequestRecord } from '../../src/domain/request';
import { buildApi, buildStore, library, range, plexResult, query } from './present-series';
export const tvHarness = () => {
  const store = buildStore();
  const states = new Map<TvTable, Map<string, TvState>>();
  const records: RequestRecord[] = [];
  store.listTvState = jest.fn(async (table) =>
    structuredClone([...(states.get(table)?.values() ?? [])])
  );
  store.putTvState = jest.fn(async (table, state) => {
    if (!states.has(table)) {
      states.set(table, new Map());
    }
    states.get(table)!.set(state.id, structuredClone(state));
  });
  const save = store.saveRequest.getMockImplementation()!;
  store.saveRequest.mockImplementation(async (row) => {
    await save(row);
    records.push(row);
  });
  store.getEpisodeRequests = jest.fn(async () =>
    Promise.all(records.map((row) => store.getRow({ request_id: row.request_id }))).then((rows) =>
      rows.filter((row): row is RequestRecord => !!row)
    )
  );
  store.getRowsByUser.mockImplementation(async (user) =>
    (await store.getEpisodeRequests!()).filter((row) => row.users.split('&').includes(String(user)))
  );
  const { api, methods } = buildApi();
  const plex = plexResult({ status: 'present', entries: [library('tv', { 3: range(1, 6) })] });
  const deps: ResolvedDependencies = withDefaultDependencies({
    api,
    store,
    logChannel: '-100',
    plex,
  });
  const handler = createCallbackQueryHandler(deps);
  const messageHandler = createMessageHandler(deps);
  const contexts = () =>
    [...(states.get('series_request_batches')?.values() ?? [])].filter(
      (state): state is TvContext => state.kind === 'context'
    );
  const click = async (data: string, user = 7) =>
    handler({
      ...query(data),
      from: { id: user, is_bot: false, first_name: 'User', username: 'alice' },
    });
  return {
    store,
    states,
    records,
    methods,
    plex,
    deps,
    handler,
    messageHandler,
    contexts,
    click,
  };
};
