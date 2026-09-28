import { formatRequestHistoryPage } from '../domain/request-history-format';
import { buildRequestHistoryPage, RequestHistoryFilter } from '../domain/request-history';
import type { ResolvedDependencies } from './types';
import { enrichVisibleRequestPage } from './request-history-enrichment';
import { requestHistoryKeyboard } from './request-history-view';

interface RequestHistorySelection {
  filter: RequestHistoryFilter;
  pageIndex: number;
}

export const buildRequestHistoryView = async (
  userId: number,
  selection: RequestHistorySelection,
  dependencies: Pick<ResolvedDependencies, 'store' | 'metadata'>
) => {
  const rows = await dependencies.store.getRowsByUser(userId);
  const page = buildRequestHistoryPage(rows, selection.filter, selection.pageIndex);
  const enrichedPage = { ...page, rows: await enrichVisibleRequestPage(page.rows, dependencies) };
  return {
    text: formatRequestHistoryPage(enrichedPage),
    replyMarkup: requestHistoryKeyboard(enrichedPage),
  };
};
