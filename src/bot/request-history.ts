import { formatRequestHistoryPage } from '../domain/request-history-format';
import { buildRequestHistoryPage, RequestHistoryFilter } from '../domain/request-history';
import { imdbMetadataProvider } from '../infrastructure/imdb';
import type { HandlerDependencies } from './types';
import { enrichVisibleRequestPage } from './request-history-enrichment';
import { requestHistoryKeyboard } from './request-history-view';

interface RequestHistorySelection {
  filter: RequestHistoryFilter;
  pageIndex: number;
}

export const buildRequestHistoryView = async (
  userId: number,
  selection: RequestHistorySelection,
  dependencies: Pick<HandlerDependencies, 'store' | 'metadata'>
) => {
  const rows = await dependencies.store.getRowsByUser(userId);
  const page = buildRequestHistoryPage(rows, selection.filter, selection.pageIndex);
  const enrichedRows = await enrichVisibleRequestPage(page.rows, {
    store: dependencies.store,
    metadata: dependencies.metadata ?? imdbMetadataProvider,
  });
  const enrichedPage = { ...page, rows: enrichedRows };
  return {
    text: formatRequestHistoryPage(enrichedPage),
    replyMarkup: requestHistoryKeyboard(enrichedPage),
  };
};
