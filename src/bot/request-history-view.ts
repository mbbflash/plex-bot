import type { InlineKeyboardButton, InlineKeyboardMarkup } from 'grammy/types';
import type { RequestHistoryFilter, RequestHistoryPage } from '../domain/request-history';

export type RequestHistoryAction =
  | { type: 'page'; filter: RequestHistoryFilter; pageIndex: number }
  | { type: 'new' }
  | { type: 'noop' };

const callbackData = (value: string): string => {
  if (Buffer.byteLength(value, 'utf8') > 64) {
    throw new Error('Request history callback exceeds Telegram limit.');
  }
  return value;
};

const pageCallback = (filter: RequestHistoryFilter, pageIndex: number): string =>
  callbackData(`requests:${filter}:${pageIndex}`);

const filterButton = (
  filter: RequestHistoryFilter,
  selected: RequestHistoryFilter,
  count: number
): InlineKeyboardButton.CallbackButton => {
  const labels: Record<RequestHistoryFilter, string> = {
    active: '🟢 Attive',
    completed: '✅ Completate',
    all: '📚 Tutte',
  };
  return {
    text: `${filter === selected ? '• ' : ''}${labels[filter]} (${count})`,
    callback_data: pageCallback(filter, 0),
  };
};

export const requestHistoryKeyboard = (page: RequestHistoryPage): InlineKeyboardMarkup => {
  const navigation: InlineKeyboardButton[] = [];
  if (page.pageIndex > 0) {
    navigation.push({ text: '◀️', callback_data: pageCallback(page.filter, page.pageIndex - 1) });
  }
  navigation.push({
    text: `${page.pageIndex + 1} / ${page.pageCount}`,
    callback_data: callbackData('requests:noop'),
  });
  if (page.pageIndex + 1 < page.pageCount) {
    navigation.push({ text: '▶️', callback_data: pageCallback(page.filter, page.pageIndex + 1) });
  }
  return {
    inline_keyboard: [
      [
        filterButton('active', page.filter, page.counts.active),
        filterButton('completed', page.filter, page.counts.completed),
      ],
      [filterButton('all', page.filter, page.counts.all)],
      navigation,
      [
        { text: '🔄 Aggiorna', callback_data: pageCallback(page.filter, page.pageIndex) },
        { text: '➕ Nuova richiesta', callback_data: callbackData('requests:new') },
      ],
    ],
  };
};

export const parseRequestHistoryAction = (data?: string): RequestHistoryAction | undefined => {
  if (data === 'requests:new') {
    return { type: 'new' };
  }
  if (data === 'requests:noop') {
    return { type: 'noop' };
  }
  const match = data?.match(/^requests:(active|completed|all):(\d+)$/);
  return match
    ? {
        type: 'page',
        filter: match[1] as RequestHistoryFilter,
        pageIndex: Number(match[2]),
      }
    : undefined;
};
