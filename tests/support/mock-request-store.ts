import { isClosed, RequestRecord, requesterIds } from '../../src/domain/request';
import { extractImdbId } from '../../src/domain/imdb-identity';
import { requestActions, withRequestAction } from '../../src/domain/request-actions';
import { seasonJoinUpdate } from '../../src/domain/season-join';
import type { RequestStore } from '../../src/infrastructure/sheet-request-store';
import { withSeasonContextActions, SeasonContext } from '../../src/domain/season-intent';

export const mockRequestStore = (): jest.Mocked<RequestStore> => {
  const rows: RequestRecord[] = [];
  const contexts = new Map<string, SeasonContext>();
  return {
    saveSeasonContexts: jest.fn(async (items) => {
      items.forEach((item) => contexts.set(item.token, structuredClone(item)));
    }),
    getSeasonContext: jest.fn(async (token) => contexts.get(token)),
    getRow: jest.fn(async (selector) =>
      rows.find((row) =>
        selector.action_id
          ? requestActions(row.action_ids).includes(selector.action_id)
          : selector.request_id
            ? row.request_id === selector.request_id
            : (row.id === selector.id ||
                (!!extractImdbId(row.id) &&
                  extractImdbId(row.id) === extractImdbId(selector.id ?? ''))) &&
              row.season === selector.season &&
              !isClosed(row)
      )
    ),
    getRowsByUser: jest.fn().mockResolvedValue([]),
    saveRequest: jest.fn(async (row) => {
      rows.push({ ...row });
    }),
    updateRequest: jest.fn(async (selector, update) => {
      const row = rows.find((item) => item.request_id === selector.request_id);
      if (row) {
        Object.assign(row, update);
      }
      // Existing tests seed getRow directly, so their returned fixture is their mutable row.
      Object.assign(selector, update);
    }),
    updateMetadata: jest.fn().mockResolvedValue(undefined),
    addUser: jest.fn(async (selector, userId, actionId, seasonJoin) => {
      const row = selector as RequestRecord;
      return Object.assign(row, {
        users: [...new Set([...requesterIds(row.users), String(userId)])].join('&'),
        action_ids: withSeasonContextActions(
          withRequestAction(row.action_ids, actionId),
          seasonJoin?.context
        ),
        ...(seasonJoin ? seasonJoinUpdate(row, seasonJoin, userId) : {}),
        delivery_status: 'pending',
        delivery_next_retry_at: '',
      });
    }),
  };
};
