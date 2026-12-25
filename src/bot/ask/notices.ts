import { extractImdbId } from '../../domain/imdb-identity';
import { episodeList, remainingEpisodes, type EpisodeGoal } from '../../domain/episode-goals';
import { requesterIds, type RequestRecord } from '../../domain/request';
import type { TitleRef } from '../../domain/title-catalog';
import type { ContentIssue, SeriesFollow, TvNotification } from '../../domain/tv-state';
import type { AdminAction } from '../admin-actions';
import { notification } from '../tv-notifications';
import { askButton } from './card';
import * as text from './texts';

type Buttons = NonNullable<TvNotification['buttons']>;

const contact: Buttons = [{ text: 'Scrivi a Matteo', url: text.MATTEO_URL }];

/** La prima riga è il titolo, come in ogni scheda: il pulsante sul problema lo rilegge da lì. */
const problem = (type: TitleRef['type'], id: string, season?: number): Buttons => [
  askButton('Ha un problema', 'problem', { type, imdb: extractImdbId(id) }, `n${season ?? ''}`),
];

const notice = (chat: number, title: string, body: string, buttons: Buttons): TvNotification => ({
  ...notification(chat, `${title}\n${body}`),
  buttons,
});

const donation = (donations: boolean): string =>
  donations ? '\n\nSe vuoi dare una mano con le spese, scrivi /dona.' : '';

const contentType = (request: RequestRecord): TitleRef['type'] =>
  request.content_type ?? (request.season === undefined ? 'movie' : 'series');

const requestTitle = (request: RequestRecord): string => request.title ?? 'La tua richiesta';

const outcome = (
  request: RequestRecord,
  subject: string,
  action: AdminAction,
  donations: boolean
): { body: string; buttons: Buttons } => {
  if (action === 'success') {
    return {
      body: `${subject} su Plex. Buona visione!${donation(donations)}`,
      buttons: problem(contentType(request), request.id, request.season),
    };
  }
  return action === 'stall'
    ? {
        body: 'Per ora non si trova in buona qualità, di solito arriva quando esce in DVD o Blu-ray. Resta in lista e ti scrivo io se arriva.',
        buttons: contact,
      }
    : {
        body: 'Mi dispiace, non si può aggiungere a Plex. Di solito succede perché è introvabile o perché occuperebbe troppo spazio.',
        buttons: contact,
      };
};

/** Esito di un film, di una serie intera o di una vecchia richiesta per stagione. */
export const requestNotices = (
  request: RequestRecord,
  action: AdminAction,
  donations: boolean
): TvNotification[] => {
  const subject = request.season === undefined ? 'È' : `La stagione ${request.season} è`;
  const { body, buttons } = outcome(request, subject, action, donations);
  return requesterIds(request.users).map((user) =>
    notice(Number(user), requestTitle(request), body, buttons)
  );
};

/** Esito della stagione o degli episodi chiesti da una sola persona. */
export const goalNotice = (
  request: RequestRecord,
  goal: EpisodeGoal,
  donations: boolean
): TvNotification => {
  const season = request.season ?? 0;
  if (goal.status === 'active') {
    const left = remainingEpisodes(goal);
    return notice(
      goal.chat,
      requestTitle(request),
      `Sono arrivati altri episodi della stagione ${season}. ${left.length === 1 ? 'Manca' : 'Mancano'} ancora ${text.episodes(left)}.`,
      []
    );
  }
  const action = ({ satisfied: 'success', paused: 'stall', denied: 'deny' } as const)[goal.status];
  const { body, buttons } = outcome(request, `La stagione ${season} è`, action, donations);
  return notice(
    goal.chat,
    requestTitle(request),
    action === 'success' ? body : `Stagione ${season}. ${body}`,
    buttons
  );
};

export const followNotice = (follow: SeriesFollow, fresh: number[]): TvNotification =>
  notice(
    follow.chat,
    follow.title ?? 'Una serie che segui',
    `Su Plex ${fresh.length === 1 ? 'è arrivato' : 'sono arrivati'} ${text.episodes(fresh)} della stagione ${follow.season}. Buona visione!`,
    problem('series', follow.imdb, follow.season)
  );

const issueOutcomes: Partial<Record<ContentIssue['status'], string>> = {
  resolved: 'Il problema che avevi segnalato è sistemato. Buona visione!',
  paused: 'Matteo sa del problema che avevi segnalato, ma per ora non si riesce a sistemare.',
  denied: 'Il problema che avevi segnalato purtroppo non si può sistemare.',
};

export const issueNotice = (issue: ContentIssue, chat: number): TvNotification =>
  notice(
    chat,
    issue.title ?? 'Una tua segnalazione',
    issueOutcomes[issue.status] ?? 'C’è una novità sul problema che avevi segnalato.',
    issue.status === 'resolved' ? [] : contact
  );

/** Riga con stagione ed episodi per il canale admin; un film non ne ha. */
export const issueScope = (issue: ContentIssue): string =>
  issue.movie
    ? 'Film'
    : `${issue.season ? `Stagione ${issue.season}` : 'Stagione non indicata'}${issue.episodes.length ? ` · ${episodeList(issue.episodes)}` : ''}`;
