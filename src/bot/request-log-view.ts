import {
  episodeList,
  goalsFromCell,
  remainingEpisodes,
  type EpisodeGoal,
} from '../domain/episode-goals';
import { formatItalianImdbUrl, requireImdbId } from '../domain/imdb-identity';
import { pendingLegacy } from '../domain/legacy-request';
import { isClosed, requesterIds, type RequestRecord } from '../domain/request';
import { seasonIntentLog } from '../domain/season-intent';
import { singleLine } from '../domain/user-text';
import { rich, type Piece } from './ask/rich';
import { smallPreview } from './telegram-messages';

/** Un messaggio del canale admin: titoli e note sono testo semplice, mai formattazione. */
export interface AdminCard extends ReturnType<typeof rich> {
  link_preview_options: ReturnType<typeof smallPreview>;
}

const MAX_TITLE = 200;
const MAX_LIST = 180;
const MAX_LINES = 6;

/** Il titolo apre la pagina IMDb; senza titolo resta l'ID, e l'anteprima dice di che si tratta. */
export const linkedTitle = (id: string, title?: string): Piece => ({
  text: singleLine(title ?? '', MAX_TITLE) || `Scheda IMDb ${requireImdbId(id)}`,
  bold: true,
  url: formatItalianImdbUrl(id),
});

/** "1-8, 10", senza le sigle degli episodi. */
export const episodeNumbers = (episodes: number[]): string => {
  const list = episodeList(episodes).replace(/E0*/g, '').replaceAll('–', '-');
  if (list.length > MAX_LIST) {
    return `${episodes.length} episodi`;
  }
  return `${episodes.length === 1 ? 'episodio' : 'episodi'} ${list}`;
};

const isSeries = ({ season, content_type }: RequestRecord): boolean =>
  season !== undefined || content_type === 'series';

/** Icona, titolo, anno e stagione: la prima riga di ogni scheda di una richiesta. */
export const requestHeader = (
  request: RequestRecord,
  icon = isSeries(request) ? '📺' : '🎬'
): Piece[] => [
  `${icon} `,
  linkedTitle(request.id, request.title),
  request.year ? ` (${singleLine(request.year, 9)})` : '',
  ...(request.season === undefined
    ? []
    : [' · ', { text: `stagione ${request.season}`, bold: true } as const]),
];

/** Solo uno username è un riferimento Telegram: un nome con la @ indicherebbe un estraneo. */
export const creator = (madeby: string): string =>
  /^\w+$/.test(madeby) ? `@${madeby}` : singleLine(madeby, 160);

const askedBy = (request: RequestRecord): string => {
  const others = requesterIds(request.users).length - 1;
  const rest = others === 1 ? ' e un’altra persona' : ` e altre ${others} persone`;
  return `${isSeries(request) ? 'chiesta' : 'chiesto'} da ${creator(request.madeby)}${others > 0 ? rest : ''}`;
};

const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

const goalStates: Record<EpisodeGoal['status'], string> = {
  active: 'Da aggiungere',
  paused: 'In attesa',
  satisfied: 'Già aggiunto',
  denied: 'Rifiutato',
};

const goalLine = (goal: EpisodeGoal): string => {
  const open = goal.status === 'active' || goal.status === 'paused';
  const what = goal.generic
    ? 'la stagione'
    : episodeNumbers(open ? remainingEpisodes(goal) : goal.episodes);
  const arrived = open && goal.satisfied.length ? `, già aggiunti ${goal.satisfied.length}` : '';
  return `${goalStates[goal.status]}, ${what} in ${goal.language === 'it' ? 'italiano' : 'qualsiasi lingua'}${arrived}${goal.generic ? ' (episodi non precisati)' : ''}`;
};

/** Chi chiede la stessa cosa sta in una riga sola; il numero serve solo se le righe sono più di una. */
const goalLines = (goals: EpisodeGoal[]): string[] => {
  const groups = new Map<string, Set<string>>();
  for (const goal of goals) {
    const line = goalLine(goal);
    groups.set(line, (groups.get(line) ?? new Set()).add(goal.user));
  }
  const lines = [...groups].map(([line, { size }]) =>
    groups.size === 1 ? line : `${line} · ${size === 1 ? '1 persona' : `${size} persone`}`
  );
  return lines.length > MAX_LINES
    ? [...lines.slice(0, MAX_LINES), `Altre ${lines.length - MAX_LINES} righe nei singoli episodi`]
    : lines;
};

const plexLine = ({ log_coverage: coverage }: RequestRecord): string[] => {
  if (!coverage) {
    return [];
  }
  if (/^(?:Non presente|Stagione non presente su Plex\.)$/.test(coverage)) {
    return ['Su Plex questa stagione non c’è'];
  }
  if (coverage === 'Non verificabile') {
    return ['Plex non rispondeva, da controllare'];
  }
  if (!/^E\d+(?:–E\d+)?(?:, E\d+(?:–E\d+)?)*$/.test(coverage)) {
    return [coverage];
  }
  const list = coverage.replace(/E0*/g, '').replaceAll('–', '-');
  return [`Su Plex ${/^\d+$/.test(list) ? 'c’è l’episodio' : 'ci sono gli episodi'} ${list}`];
};

const details = (request: RequestRecord): string[] => {
  if (request.episode_goals) {
    return [
      ...goalLines(goalsFromCell(request.episode_goals)),
      ...(request.season_intents ? [seasonIntentLog(request.season_intents)] : []),
      ...(pendingLegacy(request) ? ['C’è anche una richiesta precedente da confermare'] : []),
      ...plexLine(request),
    ];
  }
  if (request.season_intents) {
    return [seasonIntentLog(request.season_intents), ...plexLine(request)];
  }
  return request.season === undefined
    ? [...(request.log_kind ? [request.log_kind] : []), ...plexLine(request)]
    : ['Da aggiungere, tutta la stagione', ...plexLine(request)];
};

const closedLine = (request: RequestRecord): string => {
  const ending = isSeries(request) ? 'a' : 'o';
  if (request.status === 'annullata') {
    return `Annullat${ending} da chi l’aveva chiest${ending}`;
  }
  const partly =
    request.status === 'declinata' &&
    goalsFromCell(request.episode_goals).some((goal) => goal.status === 'satisfied');
  const result = request.status === 'completata' ? 'Aggiunt' : 'Rifiutat';
  return `${result}${ending}${partly ? ' in parte' : ''} · ${askedBy(request)}`;
};

const closedIcons: Partial<Record<string, string>> = {
  completata: '✅',
  declinata: '❌',
  annullata: '🚫',
};

/**
 * La scheda di una richiesta. `ending` prende il posto dello stato, per una domanda o un avviso.
 * Chiusa occupa due righe, ma il titolo resta.
 */
export const requestCard = (request: RequestRecord, ending?: Piece[]): AdminCard => {
  if (isClosed(request)) {
    return {
      ...rich([
        ...requestHeader(request, closedIcons[request.status!]),
        `\n${closedLine(request)}`,
      ]),
      link_preview_options: smallPreview(request.title ? undefined : requireImdbId(request.id)),
    };
  }
  const lines = details(request);
  return {
    ...rich([
      ...requestHeader(request),
      `\n${capital(askedBy(request))}${lines.length ? `\n\n${lines.join('\n')}` : ''}\n\n`,
      ...(ending ?? [request.status === 'attesa' ? '⏸️ In attesa' : '📨 Nuova']),
    ]),
    link_preview_options: smallPreview(requireImdbId(request.id)),
  };
};
