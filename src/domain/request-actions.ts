const CELL_LIMIT = 40_000;
/** Servono a riconoscere un tocco ripetuto: oltre questo numero escono i più vecchi. */
const MAX_ACTIONS = 200;

export const validateCell = (value: string): string => {
  if (value.length > CELL_LIMIT) {
    throw new Error('Request cell size limit exceeded');
  }
  return value;
};

export const requestActions = (cell?: string): string[] => {
  if (!cell) {
    return [];
  }
  const value: unknown = JSON.parse(cell);
  if (!Array.isArray(value) || value.some((id) => typeof id !== 'string' || !id)) {
    throw new Error('Invalid request action history');
  }
  return [...new Set(value as string[])];
};

export const withRequestAction = (cell: string | undefined, actionId?: string): string =>
  validateCell(
    JSON.stringify(
      [...new Set([...requestActions(cell), ...(actionId ? [actionId] : [])])].slice(-MAX_ACTIONS)
    )
  );

/** Una nuova versione può perdere solo le azioni più vecchie, quelle uscite per il limite. */
export const keepsRequestActions = (previous: string | undefined, next: string): boolean => {
  const kept = new Set(requestActions(next));
  const history = requestActions(previous);
  const added = [...kept].filter((id) => !history.includes(id));
  return [...history, ...added].slice(-MAX_ACTIONS).every((id) => kept.has(id));
};
