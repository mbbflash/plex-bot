import type { InlineKeyboardButton } from 'grammy/types';
import { extractImdbId } from '../domain/imdb-identity';
import { plexSince } from '../domain/plex-format';
import { requesterIds, type RequestRecord } from '../domain/request';
import type { ContentIssue } from '../domain/tv-state';
import { singleLine } from '../domain/user-text';
import { bold, rich, type Piece } from './ask/rich';
import { issueReasons } from './issue-card';

/** Così una pagina resta sotto i 4096 caratteri e i 100 collegamenti di un messaggio. */
const PAGE = 25;
const MAX_TITLE = 60;

/** Il titolo apre la sua scheda; se la scheda non è in un canale resta testo semplice. */
const cardLink = (
  { id, title, season }: { id: string; title?: string; season?: number },
  chat?: string | number,
  message?: string | number
): Piece => {
  const channel = /^-100(\d+)$/.exec(String(chat))?.[1];
  const name = singleLine(title ?? '', MAX_TITLE) || extractImdbId(id) || 'Senza titolo';
  return {
    text: `${name}${season ? `, stagione ${season}` : ''}`,
    ...(channel && message ? { url: `https://t.me/c/${channel}/${message}` } : {}),
  };
};

export const requestLink = (request: RequestRecord): Piece =>
  cardLink(request, request.chat_id, request.msg_id);

const requestLine = (request: RequestRecord): Piece[] => {
  const people = requesterIds(request.users).length;
  const details = [
    plexSince([new Date(request.timestamp)]),
    people > 1 ? `${people} persone` : undefined,
  ].filter(Boolean);
  return [requestLink(request), details.length ? ` · ${details.join(', ')}` : ''];
};

const issueLine = (issue: ContentIssue): Piece[] => [
  cardLink({ ...issue, id: issue.imdb }, issue.log?.chat, issue.log?.message),
  ` · ${issueReasons[issue.reason].told}`,
];

const paused = ({ status }: RequestRecord): boolean => status === 'attesa';
const go = (text: string, page: number): InlineKeyboardButton => ({
  text,
  callback_data: `ap:${page}`,
});

/** Tutto ciò che aspetta chi gestisce il bot, prima il più recente. */
export const openList = (requests: RequestRecord[], issues: ContentIssue[], wanted = 0) => {
  const recent = requests.toSorted((a, b) => b.timestamp.localeCompare(a.timestamp));
  const groups: [string, Piece[][]][] = [
    ['📨 Nuove', recent.filter((item) => !paused(item)).map(requestLine)],
    ['🔧 Problemi', issues.filter(({ status }) => status === 'active').map(issueLine)],
    [
      '⏸️ In attesa',
      [
        ...recent.filter(paused).map(requestLine),
        ...issues.filter(({ status }) => status === 'paused').map(issueLine),
      ],
    ],
  ];
  const lines = groups.flatMap(([name, items]) =>
    items.map((line) => ({ header: `${name}, ${items.length}`, line }))
  );
  const last = Math.max(0, Math.ceil(lines.length / PAGE) - 1);
  const page = Math.min(wanted, last);
  const shown = lines.slice(page * PAGE, (page + 1) * PAGE);
  return {
    ...rich([
      '📋 ',
      bold('Da gestire'),
      last ? `, pagina ${page + 1} di ${last + 1}` : '',
      ...shown.flatMap(({ header, line }, index) => [
        ...(header === shown[index - 1]?.header ? [] : ['\n\n', bold(header)]),
        '\n',
        ...line,
      ]),
      lines.length ? '\n\nTocca un titolo per aprire la sua scheda.' : '\n\nNon c’è niente.',
    ]),
    link_preview_options: { is_disabled: true },
    reply_markup: {
      inline_keyboard: [
        ...(last
          ? [
              [
                ...(page ? [go('◀ Prima', page - 1)] : []),
                ...(page < last ? [go('Dopo ▶', page + 1)] : []),
              ],
            ]
          : []),
        [go('🔄 Aggiorna', page)],
      ],
    },
  };
};
