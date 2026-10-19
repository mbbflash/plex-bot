import type { GoogleSpreadsheetRow } from 'google-spreadsheet';
import { extractImdbId } from '../domain/imdb-identity';
import { isClosed, sameSeason, type RequestRecord } from '../domain/request';
import { requestActions } from '../domain/request-actions';
import { optionalString } from './sheet-request-record';
import type { RequestSelector } from './request-store';

export const matchesRequestId = (row: GoogleSpreadsheetRow<RequestRecord>, id: string): boolean => {
  const expected = extractImdbId(id);
  const rowId = String(row.get('id') ?? '');
  const candidate = extractImdbId(rowId);
  return expected === undefined ? rowId === id : candidate === expected;
};

/** Cerca una riga ancora modificabile, ignorando lo storico chiuso. */
export const findRequestRow = (
  rows: GoogleSpreadsheetRow<RequestRecord>[],
  request: RequestSelector
): GoogleSpreadsheetRow<RequestRecord> | undefined => {
  const matches = rows.filter((row) => {
    if (request.action_id) {
      return requestActions(optionalString(row.get('action_ids'))).includes(request.action_id);
    }
    if (request.request_id) {
      return row.get('request_id') === request.request_id;
    }
    if (request.chat_id && request.msg_id) {
      return (
        String(row.get('chat_id')) === request.chat_id &&
        String(row.get('msg_id')) === request.msg_id &&
        !isClosed({ status: row.get('status') })
      );
    }
    if (
      !request.id ||
      !matchesRequestId(row, request.id) ||
      !sameSeason(row.get('season'), request.season)
    ) {
      return false;
    }
    return request.timestamp
      ? String(row.get('timestamp')) === request.timestamp
      : !isClosed({ status: row.get('status') });
  });
  if (matches.length > 1) {
    throw new Error('Ambiguous request identity');
  }
  return matches[0];
};
