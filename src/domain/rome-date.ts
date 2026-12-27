export interface RomeDate {
  year: number;
  /** Da 1 a 12. */
  month: number;
  day: number;
  hour: number;
}

const parts = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Rome',
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
  hour: 'numeric',
  hourCycle: 'h23',
});

/** L'ora di chi legge i messaggi, non quella UTC del server; segue anche l'ora legale. */
export const romeDate = (time: number): RomeDate => {
  const values = Object.fromEntries(
    parts.formatToParts(time).map(({ type, value }) => [type, Number(value)])
  );
  return { year: values.year, month: values.month, day: values.day, hour: values.hour };
};

/** Mesi contati dall'anno zero: la differenza tra due date è una sottrazione. */
export const monthNumber = ({ year, month }: RomeDate): number => year * 12 + month - 1;

export const monthNames = [
  'gennaio',
  'febbraio',
  'marzo',
  'aprile',
  'maggio',
  'giugno',
  'luglio',
  'agosto',
  'settembre',
  'ottobre',
  'novembre',
  'dicembre',
];
