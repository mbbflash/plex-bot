import { appendFileSync } from 'node:fs';

/**
 * Il riepilogo che GitHub mostra nella pagina dell'esecuzione. È pubblico: solo esiti e numeri.
 * Va anche nel log, l'unico che si legge dalle API; lì l'output normale viene scartato.
 */
export const summarize = (lines: string[]): void => {
  const file = process.env.GITHUB_STEP_SUMMARY;
  const text = lines.join('\n');
  if (file) {
    appendFileSync(file, `${text}\n`);
    console.error(text);
  } else {
    console.log(text);
  }
};
