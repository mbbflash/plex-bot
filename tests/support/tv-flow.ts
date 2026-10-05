import { withDefaultDependencies } from '../../src/bot/dependencies';
import type { ResolvedDependencies } from '../../src/bot/types';
import { createCallbackQueryHandler } from '../../src/bot/handlers/callback-query-handler';
import { createMessageHandler } from '../../src/bot/handlers/message-handler';
import type { TvState, TvTable, TvContext } from '../../src/domain/tv-state';
import type { RequestRecord } from '../../src/domain/request';
import type { EpisodeCatalog } from '../../src/domain/tv-catalog';
import { buildApi, buildStore, library, range, IMDB, plexResult, query } from './present-series';
export const sampleCatalog = (season = 3): EpisodeCatalog => ({
  imdbId: IMDB,
  season,
  observedAt: new Date().toISOString(),
  episodes: range(1, 8).map((episode) => ({ episode, airDate: '2026-08-01' })),
});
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
  const catalog = {
    series: jest.fn(async () => ({
      imdbId: IMDB,
      providerId: 1,
      title: 'Serie',
      observedAt: new Date().toISOString(),
      seasons: [1, 2, 3, 4, 5, 6].map((season) => ({
        season,
        airDate: season > 3 ? '2027-01-01' : '2026-08-01',
      })),
    })),
    season: jest.fn(async (_id: string, season: number) => sampleCatalog(season)),
    seasons: jest.fn(async (_id: string, seasons: number[]) => seasons.map(sampleCatalog)),
  };
  const deps: ResolvedDependencies = withDefaultDependencies({
    api,
    store,
    logChannel: '-100',
    plex,
    tvCatalog: catalog,
    tvFlowEnabled: true,
    metadata: { find: jest.fn(async () => ({ status: 'unavailable' as const })) },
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
    catalog,
    deps,
    handler,
    messageHandler,
    contexts,
    click,
  };
};
