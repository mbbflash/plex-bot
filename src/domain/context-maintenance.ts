import { parseSeasonContext } from './season-intent';
import { parseTvState } from './tv-state';

type ContextTable = 'season_contexts' | 'series_request_batches';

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
