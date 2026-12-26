import { monthNames, romeDate } from '../../domain/rome-date';

const number = new Intl.NumberFormat('it-IT', { maximumFractionDigits: 0, useGrouping: 'always' });
const decimal = new Intl.NumberFormat('it-IT', { maximumFractionDigits: 1 });

export const count = (value: number, one: string, many: string) =>
  `${number.format(value)} ${value === 1 ? one : many}`;
export const people = (value: number) => count(value, 'persona', 'persone');
export const films = (value: number) => count(value, 'film', 'film');
export const episodes = (value: number) => count(value, 'episodio', 'episodi');
export const series = (value: number) => count(value, 'serie', 'serie');

export const size = (bytes: number) =>
  bytes >= 1e12 ? `${decimal.format(bytes / 1e12)} TB` : `${number.format(bytes / 1e9)} GB`;

export const dayText = (time: number) => {
  const { day, month } = romeDate(time);
  return `${day === 1 ? '1º' : day} ${monthNames[month - 1]}`;
};

export const monthText = (time: number) => {
  const { month, year } = romeDate(time);
  return `${monthNames[month - 1]} ${year}`;
};
