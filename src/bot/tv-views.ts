import type { InlineKeyboardButton } from 'grammy/types';
import type { ResolvedDependencies } from './types';
import { formatItalianImdbUrl } from '../domain/imdb-identity';
import { formatSeason } from '../domain/episode-code';
import { latestRegularSeason } from '../domain/plex-format';
import { seasonState } from '../domain/series-overview';
import { romeDay } from '../domain/tv-catalog';
import { episodeList } from '../domain/episode-goals';
import { plexCheckOptions } from '../domain/plex-availability';
import { tvButton, tvPresent, tvCatalog } from './tv-common';
const back = (imdb: string) => tvButton('Indietro', `tv:home:${imdb}`);
export const checkTv = (deps: ResolvedDependencies, imdb: string, fresh = false) =>
  deps.plex.find(
    imdb,
    'series',
    plexCheckOptions(deps.metadata, imdb, 'series', fresh ? { skipRecent: true } : undefined)
  );
export const showTvHome = async (
  deps: ResolvedDependencies,
  target: {
    user: number;
    chat: number;
    imdb: string;
    messageId?: number;
  }
) => {
  const { chat, imdb, messageId } = target;
  const [availability, series] = await Promise.all([
    checkTv(deps, imdb),
    tvCatalog(deps).series(imdb),
  ]);
  const latest = latestRegularSeason(availability);
  const season = latest ?? 1;
  const state = seasonState(availability, season);
  const summary =
    availability.status === 'unknown'
      ? 'Disponibilità Plex non verificabile.'
      : availability.status === 'absent'
        ? 'Questa serie non è ancora su Plex.'
        : latest === undefined
          ? 'Su Plex sono presenti soltanto speciali.'
          : `${formatSeason(season)} su Plex: ${state.kind === 'present' ? episodeList(state.episodes) : 'numerazione non verificabile'}.`;
  const keyboard: InlineKeyboardButton[][] = [
    [
      tvButton(
        latest === undefined ? 'Richiedi S01' : `Aggiorna ${formatSeason(season)}`,
        `tv:update:${imdb}:${season}`
      ),
    ],
  ];
  const next =
    latest === undefined ? undefined : series?.seasons.find((item) => item.season === season + 1);
  if (next) {
    keyboard.push([
      tvButton(
        next.airDate && next.airDate < romeDay()
          ? `Richiedi ${formatSeason(next.season)}`
          : `Segui ${formatSeason(next.season)} · uscite da verificare`,
        `tv:${next.airDate && next.airDate < romeDay() ? 'update' : 'follow'}:${imdb}:${next.season}`
      ),
    ]);
  }
  keyboard.push([tvButton('Altre opzioni', `tv:options:${imdb}:${season}`)]);
  const older =
    availability.status === 'present' && latest !== undefined
      ? availability.entries
          .flatMap((entry) => (entry.details.kind === 'series' ? entry.details.seasons : []))
          .some(
            (n) =>
              n > 0 &&
              n < latest &&
              seasonState(availability, n).kind === 'present' &&
              (
                seasonState(availability, n) as {
                  missing?: number[];
                }
              ).missing?.length
          )
      : false;
  await tvPresent(deps, {
    chat: chat,
    text: `${series?.title ?? 'Serie TV'}\n${summary}${older ? '\nCi sono buchi nella numerazione di stagioni precedenti: apri Altre opzioni.' : ''}\n\n${formatItalianImdbUrl(imdb)}`,
    keyboard: keyboard,
    messageId: messageId,
  });
};
export const showTvOptions = async (
  deps: ResolvedDependencies,
  target: {
    chat: number;
    imdb: string;
    season: number;
    messageId?: number;
  }
) => {
  const { chat, imdb, season, messageId } = target;
  return tvPresent(deps, {
    chat: chat,
    text: `Scegli cosa ti serve · ${formatSeason(season)}\n${formatItalianImdbUrl(imdb)}`,
    keyboard: [
      [tvButton('Altre stagioni', `tv:pick:${imdb}:0`)],
      [tvButton('Scegli episodi', `tv:episodes:${imdb}:${season}`)],
      [tvButton('Tutte le stagioni uscite', `tv:whole:${imdb}`)],
      [tvButton('Speciali S00', `tv:update:${imdb}:0`)],
      [tvButton('Segui nuove disponibilità', `tv:follow:${imdb}:${season}`)],
      [tvButton('Segnala un problema', `tv:issue:${imdb}:${season}`)],
      [back(imdb)],
    ],
    messageId: messageId,
  });
};
export const showTvPicker = async (
  deps: ResolvedDependencies,
  target: {
    chat: number;
    imdb: string;
    page: number;
    messageId?: number;
  }
) => {
  const { chat, imdb, page, messageId } = target;
  const [series, availability] = await Promise.all([
    tvCatalog(deps).series(imdb),
    checkTv(deps, imdb),
  ]);
  const plexSeasons =
    availability.status === 'present'
      ? availability.entries.flatMap((entry) =>
          entry.details.kind === 'series' ? entry.details.seasons : []
        )
      : [];
  const seasons = [
    ...new Set([...(series?.seasons.map((item) => item.season) ?? []), ...plexSeasons]),
  ].toSorted((a, b) => a - b);
  const pageCount = Math.max(1, Math.ceil(seasons.length / 6));
  const index = Math.min(page, pageCount - 1);
  const buttons = seasons
    .slice(index * 6, index * 6 + 6)
    .map((n) => tvButton(formatSeason(n), `tv:update:${imdb}:${n}`));
  const keyboard: InlineKeyboardButton[][] = [];
  for (let i = 0; i < buttons.length; i += 3) {
    keyboard.push(buttons.slice(i, i + 3));
  }
  const nav: InlineKeyboardButton[] = [];
  if (index > 0) {
    nav.push(tvButton('◀', `tv:pick:${imdb}:${index - 1}`));
  }
  if (index + 1 < pageCount) {
    nav.push(tvButton('▶', `tv:pick:${imdb}:${index + 1}`));
  }
  if (nav.length) {
    keyboard.push(nav);
  }
  keyboard.push([tvButton('Inserisci stagione o episodi', `tv:manual:${imdb}`)], [back(imdb)]);
  await tvPresent(deps, {
    chat: chat,
    text: `Scegli stagione · ${index + 1}/${pageCount}\n${seasons.length ? '' : 'Il catalogo delle stagioni non è verificabile.\n'}${formatItalianImdbUrl(imdb)}`,
    keyboard: keyboard,
    messageId: messageId,
  });
};
export { showTvSummary, prepareTvUpdate, prepareTvWhole } from './tv-planning';
