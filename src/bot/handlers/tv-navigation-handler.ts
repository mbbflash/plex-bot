import type { CallbackQuery } from 'grammy/types';
import type { ResolvedDependencies } from '../types';
import {
  openHome,
  openOptions,
  openPicker,
  openUpdate,
  openWhole,
  openEpisodeInput,
  openFollow,
  openGeneric,
  openIssue,
  openIssueInput,
} from './tv-navigation-actions';
export const handleTvNavigation = async (query: CallbackQuery, deps: ResolvedDependencies) => {
  if (!query.message) {
    return false;
  }
  const action = query.data ?? '';
  const oldManual = action.match(/^season:start:(tt\d{1,10})(?::\d+)?$/);
  const route = action.match(
    /^tv:(home|options|pick|update|episodes|manual|follow|issue|reason|generic|whole):(tt\d{1,10})(?::(\d{1,4}))?(?::(audio|subtitles|file|quality|other))?$/
  );
  if ((!route && !oldManual) || (route?.[1] === 'reason' && !route[4])) {
    return /^(?:tc|td|tl|tx|tu|tv):/.test(action);
  }
  const mode = oldManual ? 'manual' : route![1];
  const handlers = {
    home: openHome,
    options: openOptions,
    pick: openPicker,
    update: openUpdate,
    whole: openWhole,
    episodes: openEpisodeInput,
    manual: openEpisodeInput,
    follow: openFollow,
    generic: openGeneric,
    issue: openIssue,
    reason: openIssueInput,
  };
  await handlers[mode as keyof typeof handlers](deps, {
    user: query.from.id,
    chat: query.message.chat.id,
    imdb: oldManual?.[1] ?? route![2],
    season: Number(route?.[3] ?? 1),
    messageId: query.message.message_id,
    route,
    mode,
  });
  return true;
};
