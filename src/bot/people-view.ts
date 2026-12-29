import type { InlineKeyboardButton } from 'grammy/types';
import { formatItalianImdbUrl } from '../domain/imdb-identity';
import { splitByLibrary, type Filmography, type Person, type PersonFilm } from '../domain/people';
import { bold, type Piece } from './ask/rich';
import { pagedList } from './paged-list';

const PEOPLE = 5;
const FILMS = 20;

export interface PersonView {
  person: string;
  /** Solo i film che mancano su Plex. */
  missing: boolean;
  page: number;
}

const button = (text: string, { person, missing, page }: PersonView): InlineKeyboardButton => ({
  text,
  callback_data: `fp:${person}:${missing ? 'm' : 'a'}:${page}`,
});

/** Più persone con lo stesso nome: si sceglie con un numero. */
export const peopleScreen = (people: Person[]) => {
  const shown = people.slice(0, PEOPLE);
  return {
    pieces: [
      '🎭 ',
      bold('Chi cerchi?'),
      '\n',
      ...shown.flatMap(({ name, about, born }, index): Piece[] => [
        `\n${index + 1}. `,
        bold(name),
        about || born ? ` · ${[about, born].filter(Boolean).join(', ')}` : '',
      ]),
      '\n\nTocca il numero giusto. Se non c’è, scrivi nome e cognome.',
    ],
    keyboard: [
      shown.map(({ id }, index) => button(`${index + 1}`, { person: id, missing: false, page: 0 })),
    ],
  };
};

const line = ({ title, imdb, date, directed, acted }: PersonFilm): Piece[] => [
  { text: title, url: formatItalianImdbUrl(imdb) },
  date ? ` · ${date.slice(0, 4)}` : '',
  directed && acted ? ', anche regia' : '',
];

/** I film di una persona, prima quelli su Plex. */
export const personScreen = (
  { name, films }: Filmography,
  library: { has(imdb: string): boolean },
  today: string,
  view: PersonView
) => {
  const { owned, missing } = splitByLibrary(films, library, today);
  const { pieces, turn } = pagedList({
    icon: '🎭',
    title: name,
    summary: `${owned.length} film su Plex, ${missing.length === 1 ? 'ne manca 1' : `ne mancano ${missing.length}`}.`,
    groups: [
      ['✅ Su Plex', view.missing ? [] : owned.map(line)],
      ['➖ Non su Plex', missing.map(line)],
    ],
    size: FILMS,
    wanted: view.page,
    go: (text, page) => button(text, { ...view, page }),
  });
  const other = { ...view, missing: !view.missing, page: 0 };
  return {
    pieces: [...pieces, '\n\nDati Wikidata; qualche titolo può mancare.'],
    keyboard: [
      ...turn,
      ...(view.missing
        ? [[button('↩️ Tutti i film', other)]]
        : owned.length && missing.length
          ? [[button('➖ Solo quelli che mancano', other)]]
          : []),
    ],
  };
};
