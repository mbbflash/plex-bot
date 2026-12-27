import { createHash } from 'node:crypto';

/** Pianifica su uno snapshot immutabile; non accede al foglio o a credenziali. */
export const planRequestIdBackfill = (rows: Record<string, unknown>[]) => {
  const ids = new Set<string>();
  const references = new Set<string>();
  const collisions: number[] = [];
  const missingReferences: number[] = [];
  const planned = rows.map((row, index) => {
    const supplied = String(row.request_id ?? '').trim();
    const digest = createHash('sha256')
      .update(JSON.stringify([index, row.id, row.season ?? '', row.timestamp, row.madeby]))
      .digest('hex');
    const requestId =
      supplied ||
      `${digest.slice(0, 8)}-${digest.slice(8, 12)}-5${digest.slice(13, 16)}-a${digest.slice(17, 20)}-${digest.slice(20, 32)}`;
    if (ids.has(requestId) || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(requestId)) {
      collisions.push(index + 2);
    }
    ids.add(requestId);
    if (!['completata', 'declinata', 'annullata'].includes(String(row.status ?? ''))) {
      if (!row.chat_id || !row.msg_id) {
        missingReferences.push(index + 2);
      } else {
        const reference = `${row.chat_id}:${row.msg_id}`;
        if (references.has(reference)) {
          collisions.push(index + 2);
        }
        references.add(reference);
      }
    }
    return { ...row, request_id: requestId };
  });
  return { rows: planned, collisions, missingReferences };
};
