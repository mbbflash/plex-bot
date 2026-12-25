import { createHash } from 'node:crypto';
import { parseSeasonContext } from './season-intent';
import { parseTvState } from './tv-state';

export type ContextTable = 'season_contexts' | 'series_request_batches';
type Snapshot = Record<ContextTable, Record<string, string>[]>;

export const contextSnapshot = (value: unknown): Snapshot => {
  const data = value as Partial<Snapshot> | null;
  if (
    !data ||
    ['season_contexts', 'series_request_batches'].some((table) => {
      const rows = data[table as ContextTable];
      return (
        !Array.isArray(rows) ||
        rows.some(
          (row) =>
            !row ||
            typeof row !== 'object' ||
            Array.isArray(row) ||
            Object.values(row).some((cell) => typeof cell !== 'string')
        )
      );
    })
  ) {
    throw new Error('Expected exported context worksheets');
  }
  return data as Snapshot;
};

/** Che cosa fare di una scelta salvata; quelle illeggibili o a metà non si toccano mai. */
export const contextDisposition = (
  table: ContextTable,
  row: Record<string, string>,
  now: number
): string => {
  try {
    if (table === 'season_contexts') {
      const context = parseSeasonContext(row.payload);
      if (
        context.token !== row.token ||
        new Date(context.expiresAt).toISOString() !== row.expires_at ||
        String(context.chatId) !== row.chat_id
      ) {
        return 'protect-inconsistent';
      }
      return context.expiresAt < now ? 'archive-expired' : 'retain-valid';
    }
    const context = parseTvState(row.payload);
    if (context.id !== row.id) {
      return 'protect-inconsistent';
    }
    if (context.kind === 'cursor') {
      return 'retain-cursor';
    }
    if (context.kind !== 'context') {
      return 'protect-invalid';
    }
    if (context.expiresAt >= now) {
      return 'retain-valid';
    }
    if (
      !context.consumed &&
      context.done.length > 0 &&
      context.done.length < context.goals.length
    ) {
      return 'protect-partial-batch';
    }
    return 'archive-expired';
  } catch {
    return 'protect-invalid';
  }
};

/** Offline plan only. Keep the full snapshot, source digest and every archived row. */
export const planContextMaintenance = (snapshot: Snapshot, now: number) => {
  if (!Number.isFinite(now)) {
    throw new Error('Invalid maintenance time');
  }
  const tables = (['season_contexts', 'series_request_batches'] as const).map((table) => {
    const decisions = snapshot[table].map((row, index) => ({
      exportIndex: index,
      reason: contextDisposition(table, row, now),
      row,
    }));
    return {
      table,
      archive: decisions.filter((item) => item.reason === 'archive-expired'),
      retain: decisions.filter((item) => item.reason !== 'archive-expired'),
    };
  });
  return {
    version: 1,
    plannedAt: new Date(now).toISOString(),
    sourceHash: createHash('sha256').update(JSON.stringify(snapshot)).digest('hex'),
    snapshot,
    tables,
  };
};
