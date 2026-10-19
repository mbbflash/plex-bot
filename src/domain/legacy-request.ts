import type { RequestRecord } from './request';

export const pendingLegacy = (request: RequestRecord): boolean =>
  request.legacy_verification === 'pending' ||
  (!!request.season_intents && !['verified', 'denied'].includes(request.legacy_verification ?? ''));
