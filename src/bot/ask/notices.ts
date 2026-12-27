import { remainingEpisodes, type EpisodeGoal } from '../../domain/episode-goals';
import { requesterIds, type RequestRecord } from '../../domain/request';
import { extractImdbId } from '../../domain/imdb-identity';
import type { ContentIssue, SeriesFollow, TvNotification } from '../../domain/tv-state';
import type { AdminAction } from '../admin-actions';
import { notification } from '../tv-notifications';
import { contactButtons } from '../contact';
import { askButton } from './card';
import { manySeasons } from './requests';
import { bold, rich, type Piece } from './rich';
import * as text from './texts';

type Buttons = NonNullable<TvNotification['buttons']>;

const home = (): Buttons => [askButton(text.HOME, 'home')];

/** Gli avvisi finiscono come ogni altro percorso: che cosa è successo e un solo modo di uscire. */
const notice = (
  chat: number,
  headline: string,
  body: Piece[],
  buttons: Buttons = home()
): TvNotification => {
  const { text: written, entities } = rich([bold(headline), '\n\n', ...body]);
  return { ...notification(chat, written), entities, buttons };
};

/** Un titolo che arriva si riconosce dall'anteprima; senza ID IMDb resta il solo testo. */
const arrived = (event: TvNotification, title: string): TvNotification => {
  const imdb = extractImdbId(title);
  return imdb ? { ...event, imdb } : event;
};

/** Il comando sta su una riga sua: a fine riga Telegram lo spezzerebbe dopo la barra. */
const donation = (donations: boolean): string =>
  donations ? '\n\nSe vuoi dare una mano con le spese, tocca\n/dona' : '';

interface Subject {
  /** Per esempio "La stagione 4 di The Bear". */
  name: Piece[];
  arrived: string;
  plural?: boolean;
}

const subjectOf = (request: RequestRecord): Subject => {
  if (!request.title) {
    return { name: ['La tua richiesta'], arrived: '✅ È arrivata!' };
  }
  const title = bold(request.title);
  if (request.season !== undefined) {
    return { name: [`La stagione ${request.season} di `, title], arrived: '✅ È arrivata!' };
  }
  const seasons = manySeasons(request);
  return seasons
    ? { name: [`Le ${seasons} di `, title], arrived: '✅ Sono arrivate!', plural: true }
    : {
        name: [title],
        arrived: request.content_type === 'series' ? '✅ È arrivata!' : '✅ È arrivato!',
      };
};

const outcome = (
  chat: number,
  { name, arrived: headline, plural }: Subject,
  action: AdminAction,
  donations: boolean
): TvNotification => {
  if (action === 'success') {
    return notice(chat, headline, [
      ...name,
      ` ${plural ? 'sono' : 'è'} su Plex. ${text.enjoy}${donation(donations)}`,
    ]);
  }
  return action === 'stall'
    ? notice(chat, '⏸️ Per ora non si trova', [
        ...name,
        ` non si ${plural ? 'trovano' : 'trova'} ancora in buona qualità, di solito succede fino all’uscita in DVD o Blu-ray. Resta in lista e ti scrivo io se arriva.\n\nNon devi fare altro.`,
      ])
    : notice(
        chat,
        '😔 Non si può aggiungere',
        [
          ...name,
          ` non si ${plural ? 'possono' : 'può'} aggiungere a Plex. Di solito succede perché è introvabile o perché occuperebbe troppo spazio.`,
        ],
        [...contactButtons(), ...home()]
      );
};

/** Esito di un film, di una serie intera o di una vecchia richiesta per stagione. */
export const requestNotices = (
  request: RequestRecord,
  action: AdminAction,
  donations: boolean
): TvNotification[] =>
  requesterIds(request.users).map((user) => {
    const event = outcome(Number(user), subjectOf(request), action, donations);
    return action === 'success' ? arrived(event, request.id) : event;
  });

/** Esito della stagione o degli episodi chiesti da una sola persona. */
export const goalNotice = (
  request: RequestRecord,
  goal: EpisodeGoal,
  donations: boolean
): TvNotification => {
  if (goal.status === 'active') {
    const left = remainingEpisodes(goal);
    const event = notice(goal.chat, '📺 Sono arrivati altri episodi', [
      ...subjectOf(request).name,
      ` non è ancora completa. ${left.length === 1 ? 'Manca' : 'Mancano'} ${text.episodes(left)}, ti scrivo io quando ${left.length === 1 ? 'arriva' : 'arrivano'}.`,
    ]);
    return arrived(event, request.id);
  }
  const action = ({ satisfied: 'success', paused: 'stall', denied: 'deny' } as const)[goal.status];
  const event = outcome(goal.chat, subjectOf(request), action, donations);
  return action === 'success' ? arrived(event, request.id) : event;
};

export const followNotice = (follow: SeriesFollow, fresh: number[]): TvNotification =>
  arrived(
    notice(follow.chat, fresh.length === 1 ? '🔔 Nuovo episodio' : '🔔 Nuovi episodi', [
      `Su Plex ${fresh.length === 1 ? 'è arrivato' : 'sono arrivati'} ${text.episodes(fresh)} della stagione ${follow.season}`,
      ...(follow.title ? [' di ', bold(follow.title)] : []),
      `. ${text.enjoy}`,
    ]),
    follow.imdb
  );

export const issueNotice = (issue: ContentIssue, chat: number): TvNotification => {
  const name = issue.title ? bold(issue.title) : 'Il titolo che avevi segnalato';
  if (issue.status === 'resolved') {
    return notice(chat, '✅ Sistemato!', [name, ` ora va bene. ${text.enjoy}`]);
  }
  return issue.status === 'paused'
    ? notice(chat, '⏸️ Ci vuole tempo', [
        name,
        ` ha ancora il problema che avevi segnalato. Matteo lo sa, ti scrivo io quando è sistemato.\n\nNon devi fare altro.`,
      ])
    : notice(
        chat,
        '😔 Non si può sistemare',
        [name, ' purtroppo resta così com’è.'],
        [...contactButtons(), ...home()]
      );
};
