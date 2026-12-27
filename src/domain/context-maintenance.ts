import { parseTvState } from './tv-state';

/** Che cosa fare di una scelta salvata; quelle illeggibili o a metà non si toccano mai. */
export const contextDisposition = (row: Record<string, string>, now: number): string => {
  try {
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
