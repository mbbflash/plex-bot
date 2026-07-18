import { isClosed, RequestRecord } from './request';

export type RequestHistoryFilter = 'active' | 'completed' | 'all';

export const REQUEST_HISTORY_PAGE_SIZE = 5;

export interface RequestHistoryCounts {
  active: number;
  completed: number;
  all: number;
}

export interface RequestHistoryPage {
  filter: RequestHistoryFilter;
  pageIndex: number;
  pageCount: number;
  counts: RequestHistoryCounts;
  rows: RequestRecord[];
}

const timestampValue = (timestamp: string): number | undefined => {
  const value = Date.parse(timestamp);
  return Number.isNaN(value) ? undefined : value;
};

const newestFirst = (left: RequestRecord, right: RequestRecord): number => {
  const leftTimestamp = timestampValue(left.timestamp);
  const rightTimestamp = timestampValue(right.timestamp);
  if (leftTimestamp === undefined) {
    return rightTimestamp === undefined ? 0 : 1;
  }
  return rightTimestamp === undefined ? -1 : rightTimestamp - leftTimestamp;
};

const isActive = (row: RequestRecord): boolean =>
  (row.status ?? '') === '' || row.status === 'attesa';

const matchesFilter = (row: RequestRecord, filter: RequestHistoryFilter): boolean => {
  if (filter === 'active') {
    return isActive(row);
  }
  return filter === 'completed' ? row.status === 'completata' : true;
};

const canonicalOrder = (rows: RequestRecord[], filter: RequestHistoryFilter): RequestRecord[] =>
  rows
    .filter((row) => matchesFilter(row, filter))
    .toSorted((left, right) => {
      if (filter === 'all' && isClosed(left) !== isClosed(right)) {
        return isClosed(left) ? 1 : -1;
      }
      return newestFirst(left, right);
    });

const requestedPage = (value: number): number =>
  Number.isSafeInteger(value) && value > 0 ? value : 0;

export const buildRequestHistoryPage = (
  rows: RequestRecord[],
  filter: RequestHistoryFilter,
  requestedPageIndex: number
): RequestHistoryPage => {
  const sorted = canonicalOrder(rows, filter);
  const pageCount = Math.max(1, Math.ceil(sorted.length / REQUEST_HISTORY_PAGE_SIZE));
  const pageIndex = Math.min(requestedPage(requestedPageIndex), pageCount - 1);
  const start = pageIndex * REQUEST_HISTORY_PAGE_SIZE;
  return {
    filter,
    pageIndex,
    pageCount,
    counts: {
      active: rows.filter(isActive).length,
      completed: rows.filter((row) => row.status === 'completata').length,
      all: rows.length,
    },
    rows: sorted.slice(start, start + REQUEST_HISTORY_PAGE_SIZE),
  };
};
