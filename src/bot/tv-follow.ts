import { createHash } from 'node:crypto';
import type { SeriesFollow, TvContext } from '../domain/tv-state';
import { episodeList } from '../domain/episode-goals';
import { formatSeason } from '../domain/episode-code';
import { seasonState } from '../domain/series-overview';
import { formatItalianImdbUrl } from '../domain/imdb-identity';
import { checkTv } from './tv-views';

import { saveTvState, tvStates, tvPresent, tvButton } from './tv-common';
import type { ResolvedDependencies } from './types';
import { assertCanFollow } from './user-limits';
export const confirmTvFollow = async (
  deps: ResolvedDependencies,
  context: TvContext,
  messageId?: number
) => {
  const id = createHash('sha256')
    .update(`${context.user}:${context.imdb}:${context.season}`)
    .digest('hex')
    .slice(0, 32);
  const follows = await tvStates(deps, 'series_follows');
  const existing = follows.find((item) => item.id === id);
  if (context.consumed) {
    await tvPresent(deps, {
      chat: context.chat,
      text: 'Questa scelta è già acquisita. Controlla e gestisci le stagioni seguite da /richieste.',
      keyboard: [[tvButton('Serie seguite', 'tv:follows:0')]],
      messageId,
    });
    return;
  }
  if (!context.consumed && !(existing?.kind === 'follow' && existing.active)) {
    assertCanFollow(
      follows.filter(
        (item): item is SeriesFollow =>
          item.kind === 'follow' && item.active && item.user === context.user
      ),
      1
    );
    const availability = await checkTv(deps, context.imdb);
    const state = seasonState(availability, context.season);
    const follow: SeriesFollow = {
      id,
      kind: 'follow',
      user: context.user,
      chat: context.chat,
      imdb: context.imdb,
      season: context.season,
      active: true,
      baselineKnown: availability.status !== 'unknown' && state.kind !== 'unnumbered',
      seen: state.kind === 'present' ? state.episodes : [],
      nextCheck: Date.now(),
      events: [],
    };
    await saveTvState(deps, 'series_follows', follow);
  }
  context.consumed = true;
  await saveTvState(deps, 'series_request_batches', context);
  await tvPresent(deps, {
    chat: context.chat,
    text: `Segui ${formatSeason(context.season)}. Ti avviserò quando verranno aggiunti nuovi episodi su Plex. L’audio italiano va verificato. Non è una richiesta di acquisizione.`,
    keyboard: [
      [tvButton('Serie seguite', 'tv:follows:0')],
      [tvButton('Indietro', `tv:home:${context.imdb}`)],
    ],
    messageId: messageId,
  });
};
export const showTvFollows = async (
  deps: ResolvedDependencies,
  target: {
    user: number;
    chat: number;
    page: number;
    messageId?: number;
  }
) => {
  const { user, chat, page, messageId } = target;
  const follows = (await tvStates(deps, 'series_follows')).filter(
    (item): item is SeriesFollow =>
      item.kind === 'follow' && item.user === String(user) && item.active
  );
  const pages = Math.max(1, Math.ceil(follows.length / 5));
  const index = Math.min(page, pages - 1),
    visible = follows.slice(index * 5, index * 5 + 5);
  const keyboard = visible.map((item) => [
    tvButton(`Disattiva ${formatSeason(item.season)} · ${item.imdb}`, `tu:${item.id}`),
  ]);
  if (index > 0) {
    keyboard.push([tvButton('◀', `tv:follows:${index - 1}`)]);
  }
  if (index + 1 < pages) {
    keyboard.push([tvButton('▶', `tv:follows:${index + 1}`)]);
  }
  keyboard.push([tvButton('Le mie richieste', 'requests:active:0')]);
  await tvPresent(deps, {
    chat: chat,
    text: `Serie seguite · ${index + 1}/${pages}\n\n${visible.map((item) => `${formatSeason(item.season)} · ${formatItalianImdbUrl(item.imdb)}\nGià osservati: ${episodeList(item.seen)}`).join('\n\n') || 'Non segui nessuna stagione.'}`,
    keyboard: keyboard,
    messageId: messageId,
  });
};
