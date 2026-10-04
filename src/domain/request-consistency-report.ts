import { extractImdbId } from './imdb-identity';
import { isClosed, normalizeSeason, RequestRecord } from './request';
import { requestActions } from './request-actions';

export const requestConsistencyReport = (rows: Partial<RequestRecord>[]) => {
  const keys = new Map<string, number[]>();
  const errors: number[] = [];
  const track = (key: string, row: number) => keys.set(key, [...(keys.get(key) ?? []), row]);
  for (const [index, row] of rows.entries()) {
    const number = index + 2;
    if (row.request_id) {
      track(`instance:${row.request_id}`, number);
    }
    const imdb = extractImdbId(row.id ?? '');
    const season = normalizeSeason(row.season);
    if (
      !imdb ||
      (row.season !== undefined && String(row.season).trim() !== '' && season === undefined)
    ) {
      errors.push(number);
    }
    if (!isClosed(row)) {
      track(`open:${imdb ?? row.id}:${season ?? 'whole'}`, number);
    }
    try {
      for (const action of requestActions(row.action_ids)) {
        track(`action:${action}`, number);
      }
    } catch {
      errors.push(number);
    }
  }
  return {
    invalidRows: [...new Set(errors)],
    collisions: [...keys.entries()]
      .filter(([, indices]) => indices.length > 1)
      .map(([key, indices]) => ({ kind: key.split(':')[0], rows: indices })),
  };
};
