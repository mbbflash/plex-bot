import type { InlineKeyboardButton } from 'grammy/types';
import { formatItalianImdbUrl } from '../domain/imdb-identity';
import { monthNames } from '../domain/rome-date';
import type { Saga, SagaTitle } from '../domain/sagas';
import type { SagasResult } from '../infrastructure/sql-sagas';
import { bold, type Piece } from './ask/rich';
import { pagedList } from './paged-list';

const SAGAS = 10;
const TITLES = 15;
const ROW = 5;

/** `list` e `hidden` sono elenchi di saghe; `saga` ne apre una e `choose` ne nasconde i titoli. */
export type SagasView =
  | { screen: 'list' | 'hidden'; page: number }
  | { screen: 'saga' | 'choose'; saga: string; page: number };

type Hidden = ReadonlySet<string>;

const button = (text: string, data: string): InlineKeyboardButton => ({
  text,
  callback_data: `sg:${data}`,
});

/** `new` scrive un messaggio a parte, così l'elenco da cui si parte resta dov'è. */
export const sagasButton = (text: string, action: 'go' | 'new' = 'go') => button(text, action);

const rows = (buttons: InlineKeyboardButton[]): InlineKeyboardButton[][] =>
  Array.from({ length: Math.ceil(buttons.length / ROW) }, (_, row) =>
    buttons.slice(row * ROW, (row + 1) * ROW)
  );

const visible = ({ id, missing }: Saga, hidden: Hidden): SagaTitle[] =>
  hidden.has(id) ? [] : missing.filter(({ imdb }) => !hidden.has(imdb));

const lacking = (count: number) => (count === 1 ? 'ne manca 1' : `ne mancano ${count}`);

const listScreen = (
  { sagas, day }: SagasResult,
  hidden: Hidden,
  { screen, page: wanted }: Extract<SagasView, { screen: 'list' | 'hidden' }>
) => {
  const shown = sagas.filter((saga) => Boolean(visible(saga, hidden).length));
  const others = sagas.filter((saga) => !visible(saga, hidden).length);
  const main = screen === 'list';
  const items = main ? shown : others;
  const { pieces, page, turn } = pagedList({
    icon: main ? '🧩' : '🙈',
    title: main ? 'Seguiti e spin-off che non hai su Plex' : 'Saghe nascoste',
    groups: [
      [
        'Saghe',
        items.map((saga, index) => [
          `${index + 1}. `,
          bold(saga.name),
          ` · ${lacking((main ? visible(saga, hidden) : saga.missing).length)}`,
        ]),
      ],
    ],
    size: SAGAS,
    wanted,
    go: (text, number) => button(text, `${main ? 'l' : 'n'}:${number}`),
  });
  const first = page * SAGAS;
  const numbers = items
    .slice(first, first + SAGAS)
    .map(({ id }, index) => button(`${first + index + 1}`, `${main ? 's' : 'h'}:${id}:0`));
  const date = `${Number(day.slice(8))} ${monthNames[Number(day.slice(5, 7)) - 1]}`;
  return {
    pieces: [
      ...pieces,
      items.length ? '\n\nTocca un numero per vedere i titoli.' : '\n\nNon c’è niente.',
      `\n\nControllo del ${date}. Dati Wikidata.`,
    ],
    keyboard: [
      ...rows(numbers),
      ...turn,
      ...(main
        ? [
            ...(others.length ? [[button(`🙈 Saghe nascoste, ${others.length}`, 'n:0')]] : []),
            [sagasButton('🔄 Rifai il controllo')],
          ]
        : [[button('↩️ Torna alle saghe', 'l:0')]]),
    ],
  };
};

const sagaScreen = (
  { sagas }: SagasResult,
  hidden: Hidden,
  saga: Saga,
  { screen, page: wanted }: SagasView
) => {
  const choosing = screen === 'choose';
  const titles = choosing ? saga.missing : visible(saga, hidden);
  // Nell'ordine in cui compaiono, così ogni numero corrisponde al suo pulsante.
  const ordered = [
    ...titles.filter(({ series }) => !series),
    ...titles.filter(({ series }) => series),
  ];
  const line = (title: SagaTitle): Piece[] => [
    choosing ? `${ordered.indexOf(title) + 1}. ` : '',
    { text: title.title, url: formatItalianImdbUrl(title.imdb) },
    ` · ${title.date.slice(0, 4)}`,
  ];
  const { pieces, page, turn } = pagedList({
    icon: '🧩',
    title: saga.name,
    groups: [
      ['🎬 Film', ordered.filter(({ series }) => !series).map(line)],
      ['📺 Serie', ordered.filter(({ series }) => series).map(line)],
    ],
    size: TITLES,
    wanted,
    go: (text, number) => button(text, `${choosing ? 'h' : 's'}:${saga.id}:${number}`),
  });
  const here = `${saga.id}:${page}`;
  const toggle = (name: string, id: string) =>
    hidden.has(id) ? button(`🙈 ${name}`, `z:${here}:${id}`) : button(name, `y:${here}:${id}`);
  const first = page * TITLES;
  // Si torna alla pagina da cui si è partiti.
  const position = sagas.filter((item) => visible(item, hidden).length).indexOf(saga);
  const back = button('↩️ Torna alle saghe', `l:${Math.max(0, Math.floor(position / SAGAS))}`);
  return {
    pieces: [
      ...pieces,
      choosing
        ? '\n\nTocca il numero di ciò che non ti interessa; toccalo di nuovo per farlo tornare.'
        : `\n\nSu Plex ne hai ${saga.owned || 1}, ${lacking(titles.length)}. In italiano o in digitale possono arrivare più tardi. Dati Wikidata.`,
    ],
    keyboard: choosing
      ? [
          ...rows(
            ordered
              .slice(first, first + TITLES)
              .map(({ imdb }, index) => toggle(`${first + index + 1}`, imdb))
          ),
          [toggle('Tutta la saga', saga.id)],
          ...turn,
          [
            visible(saga, hidden).length
              ? button('Fatto', `s:${saga.id}:0`)
              : button('Fatto', 'l:0'),
          ],
        ]
      : [...turn, [button('🙈 Non mi interessa...', `h:${here}`)], [back]],
  };
};

/** Il messaggio del risultato; una saga che non c'è più riporta all'elenco. */
export const sagasScreen = (result: SagasResult, hidden: Hidden, view: SagasView) => {
  if (view.screen === 'list' || view.screen === 'hidden') {
    return listScreen(result, hidden, view as Extract<SagasView, { screen: 'list' | 'hidden' }>);
  }
  const { saga: id } = view as Extract<SagasView, { saga: string }>;
  const saga = result.sagas.find((item) => item.id === id);
  return saga
    ? sagaScreen(result, hidden, saga, view)
    : listScreen(result, hidden, { screen: 'list', page: 0 });
};
