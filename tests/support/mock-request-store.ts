import { isClosed, RequestRecord, requesterIds } from '../../src/domain/request';
import { extractImdbId } from '../../src/domain/imdb-identity';
import { requestActions, withRequestAction } from '../../src/domain/request-actions';
import type { RequestStore } from '../../src/infrastructure/request-store';

export const mockRequestStore = (): jest.Mocked<RequestStore> => {
  const rows: RequestRecord[] = [];
  return {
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
    addUser: jest.fn(async (selector, userId, actionId) => {
      const row = selector as RequestRecord;
      return Object.assign(row, {
        users: [...new Set([...requesterIds(row.users), String(userId)])].join('&'),
        action_ids: withRequestAction(row.action_ids, actionId),
        delivery_status: 'pending',
        delivery_next_retry_at: '',
      });
    }),
  };
};
