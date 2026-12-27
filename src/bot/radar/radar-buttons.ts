import type { InlineKeyboardMarkup } from 'grammy/types';
import type { RadarList } from '../../infrastructure/sql-radar';

const ROW = 5;

/** Chiuso, un solo pulsante: chi legge soltanto non trova una tastiera di numeri. */
export const listButtons = ({ id }: Pick<RadarList, 'id'>): InlineKeyboardMarkup => ({
  inline_keyboard: [[{ text: '🙈 Non mi interessa...', callback_data: `rd:open:${id}` }]],
});

/** Un numero per titolo, come nel messaggio; il pulsante dice lo stato voluto, non "inverti". */
export const numberButtons = (
  { id, items }: RadarList,
  hidden: ReadonlySet<string>
): InlineKeyboardMarkup => {
  const numbers = items.map(({ key }, index) =>
    hidden.has(key)
      ? { text: `🙈 ${index + 1}`, callback_data: `rd:show:${id}:${index}` }
      : { text: `${index + 1}`, callback_data: `rd:hide:${id}:${index}` }
  );
  const rows = Array.from({ length: Math.ceil(numbers.length / ROW) }, (_, row) =>
    numbers.slice(row * ROW, (row + 1) * ROW)
  );
  return { inline_keyboard: [...rows, [{ text: 'Fatto', callback_data: `rd:close:${id}` }]] };
};
