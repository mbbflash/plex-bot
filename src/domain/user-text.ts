/** Testo libero su una sola riga: senza a capo né caratteri invisibili non può imitare altri campi. */
export const singleLine = (value: string, limit: number): string =>
  [...value.replace(/[\p{C}\p{Z}\u115f\u1160\u2800\u3164\uffa0]+/gu, ' ').trim()]
    .slice(0, limit)
    .join('')
    .trim();
