import { romeDay } from './calendar-day';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const isValidDate = (date: Date | undefined): date is Date =>
  date !== undefined && !Number.isNaN(date.valueOf());

const monthFormatter = new Intl.DateTimeFormat('it-IT', {
  month: 'long',
  year: 'numeric',
  timeZone: 'Europe/Rome',
});
const RECENT_DAYS = 30;
/** Plex nasce nel 2008: una data precedente, o futura, è un errore della libreria. */
const PLEX_BIRTH = Date.UTC(2008, 0);

/** "da ieri", "da 12 giorni" o "da marzo 2024" per la data più vecchia; contano i giorni italiani. */
export const plexSince = (dates: (Date | undefined)[], now = new Date()): string | undefined => {
  const [first] = dates
    .filter(isValidDate)
    .map((date) => date.valueOf())
    .filter((time) => time >= PLEX_BIRTH)
    .toSorted((left, right) => left - right);
  if (first === undefined || first > now.valueOf()) {
    return undefined;
  }
  const date = new Date(first);
  const days = Math.round((Date.parse(romeDay(now)) - Date.parse(romeDay(date))) / DAY);
  if (days > RECENT_DAYS) {
    return `da ${monthFormatter.format(date)}`;
  }
  return ['da oggi', 'da ieri'][days] ?? `da ${days} giorni`;
};
