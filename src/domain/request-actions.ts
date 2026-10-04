const CELL_LIMIT = 40_000;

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
  const value: unknown = JSON.parse(validateCell(cell));
  if (!Array.isArray(value) || value.some((id) => typeof id !== 'string' || !id)) {
    throw new Error('Invalid request action history');
  }
  return [...new Set(value as string[])];
};

export const withRequestAction = (cell: string | undefined, actionId?: string): string =>
  validateCell(
    JSON.stringify([...new Set([...requestActions(cell), ...(actionId ? [actionId] : [])])])
  );
