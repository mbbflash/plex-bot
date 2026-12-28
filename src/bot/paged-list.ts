import type { InlineKeyboardButton } from 'grammy/types';
import { bold, type Piece } from './ask/rich';

interface PagedList {
  icon: string;
  title: string;
  /** Una riga sotto il titolo. */
  summary?: string;
  /** Il nome di ogni gruppo e le sue righe; quelli vuoti non si mostrano. */
  groups: [string, Piece[][]][];
  size: number;
  wanted: number;
  go: (text: string, page: number) => InlineKeyboardButton;
}

/** Un elenco a gruppi diviso in pagine; una pagina che non c'è più porta all'ultima. */
export const pagedList = ({ icon, title, summary, groups, size, wanted, go }: PagedList) => {
  const lines = groups.flatMap(([name, items]) =>
    items.map((line) => ({ header: `${name}, ${items.length}`, line }))
  );
  const last = Math.max(0, Math.ceil(lines.length / size) - 1);
  const page = Math.min(wanted, last);
  const shown = lines.slice(page * size, (page + 1) * size);
  const pieces: Piece[] = [
    `${icon} `,
    bold(title),
    last ? `, pagina ${page + 1} di ${last + 1}` : '',
    summary ? `\n${summary}` : '',
    ...shown.flatMap(({ header, line }, index) => [
      ...(header === shown[index - 1]?.header ? [] : ['\n\n', bold(header)]),
      '\n',
      ...line,
    ]),
  ];
  // Uno per riga: affiancati, sul telefono i nomi si tagliano.
  const turn = [
    ...(page ? [[go('◀ Pagina precedente', page - 1)]] : []),
    ...(page < last ? [[go('Pagina successiva ▶', page + 1)]] : []),
  ];
  return { pieces, page, turn };
};
