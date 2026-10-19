import { withStoreReads } from '../infrastructure/request-store';
import { formatRequestHistoryPage } from '../domain/request-history-format';
import { buildRequestHistoryPage, RequestHistoryFilter } from '../domain/request-history';
import type { ResolvedDependencies } from './types';
import { enrichVisibleRequestPage } from './request-history-enrichment';
import { requestHistoryKeyboard } from './request-history-view';
import { personalRequest } from '../domain/episode-goals';

interface RequestHistorySelection {
  filter: RequestHistoryFilter;
  pageIndex: number;
}

export const buildRequestHistoryView = async (
  userId: number,
  selection: RequestHistorySelection,
  dependencies: Pick<ResolvedDependencies, 'store' | 'metadata'>
) =>
  withStoreReads(dependencies.store, async () => {
    const rows = await dependencies.store.getRowsByUser(userId);
    const page = buildRequestHistoryPage(
      rows.map((row) => personalRequest(row, String(userId))),
      selection.filter,
      selection.pageIndex
    );
    const enrichedPage = { ...page, rows: await enrichVisibleRequestPage(page.rows, dependencies) };
    const replyMarkup = requestHistoryKeyboard(enrichedPage);
    if (dependencies.store.listTvState) {
      replyMarkup.inline_keyboard.push([
        { text: 'Serie seguite', callback_data: 'tv:follows:0' },
        { text: 'Segnalazioni', callback_data: 'tv:issues:0' },
      ]);
    }
    return {
      text: formatRequestHistoryPage(enrichedPage),
      replyMarkup,
    };
  });
