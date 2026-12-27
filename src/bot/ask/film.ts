import { requestActions } from '../../domain/request-actions';
import type { RequestRecord } from '../../domain/request';
import type { AvailabilityResult } from '../../domain/plex-availability';
import { plexSince } from '../../domain/plex-format';
import type { AskDependencies, Asker, KnownTitle } from './card';
import { tellPresent } from './present-notice';
import { openRequests, PLEX_UNKNOWN, requestWhole } from './requests';
import { bold } from './rich';
import { say, type Screen } from './screen';
import { ending } from './screens';
import * as text from './texts';

/** Da quando si può vedere: conta la copia più vecchia, se il film sta in più librerie. */
const present = (
  { ref, title }: KnownTitle,
  availability: AvailabilityResult & { status: 'present' }
): Screen => {
  const since = plexSince(
    availability.entries.map(({ details }) =>
      details.kind === 'movie' ? details.addedAt : undefined
    )
  );
  return ending(
    '✅ C’è già!',
    [bold(title), ` è già su Plex${since ? ` ${since}` : ''}. ${text.enjoy}`],
    { imdb: ref.imdb, closing: text.watchIt('movie') }
  );
};

export const waiting = ({ ref, title }: KnownTitle, rows: RequestRecord[], what = ''): Screen => {
  const paused = rows.every((row) => row.status === 'attesa');
  return ending(
    paused ? '⏸️ Per ora non si trova' : '⏳ È in arrivo',
    [
      'Avevi già chiesto ',
      ...(what ? [`${what} di `] : []),
      bold(title),
      paused
        ? '. Resta in lista e ti scrivo io se arriva.'
        : ' a Matteo. Quando arriva ti scrivo io.',
    ],
    { imdb: ref.imdb }
  );
};

/** La richiesta è nata da questo stesso tocco, che Telegram ha consegnato di nuovo. */
export const madeNow = (rows: RequestRecord[], { query }: Asker): boolean =>
  !!query &&
  rows
    .flatMap((row) => requestActions(row.action_ids))
    .some((action) => action === query.id || action.startsWith(`tv:${query.id}:`));

export const unverified = 'Ora non riesco a guardare su Plex, quindi controlla lui se c’è già. ';

/** Il sì vale anche come richiesta: la proposta lo dice prima. */
export const confirmFilm = async (
  deps: AskDependencies,
  asker: Asker,
  known: KnownTitle
): Promise<void> => {
  const { imdb } = known.ref;
  const [availability, open] = await Promise.all([
    deps.plex.find(imdb, 'movie', { title: known.title }),
    openRequests(deps, asker.user.id, imdb),
  ]);
  if (availability.status === 'present') {
    await say(deps, asker, present(known, availability));
    await tellPresent(deps, asker, known);
    return;
  }
  if (open.length && !madeNow(open, asker)) {
    await say(deps, asker, waiting(known, open));
    return;
  }
  const unknown = availability.status === 'unknown';
  await requestWhole(deps, asker, known, unknown ? { kind: PLEX_UNKNOWN } : {});
  await say(
    deps,
    asker,
    ending(
      '✅ Fatto!',
      [
        'Ho chiesto ',
        bold(known.title),
        ` a Matteo. ${unknown ? unverified : ''}Quando arriva su Plex ti scrivo io.`,
      ],
      { imdb }
    )
  );
};
