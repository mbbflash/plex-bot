/** Testo libero su una sola riga: senza a capo né caratteri invisibili non può imitare altri campi. */
export const singleLine = (value: string, limit: number): string =>
  [...value.replace(/[\p{C}\p{Z}]+/gu, ' ').trim()].slice(0, limit).join('').trim();
