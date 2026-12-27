import type { InlineKeyboardButton, InlineKeyboardMarkup } from 'grammy/types';
import { romeDay } from '../domain/calendar-day';
import { runWithConcurrency } from '../domain/concurrency';
import { formatItalianImdbUrl } from '../domain/imdb-identity';
import { findNews, isOld, type NewsGroup, type PlexSeasons } from '../domain/new-episodes';
import type { TmdbSwitch } from '../domain/tmdb-switch';
import { singleLine } from '../domain/user-text';
import { PlexClientError } from '../infrastructure/plex-client-error';
import type { PlexShow } from '../infrastructure/plex-shows';
import type {
  ListedSeries,
  NewEpisodesResult,
  NewEpisodesRun,
  SqlNewEpisodes,
} from '../infrastructure/sql-new-episodes';
import type { RadarCatalog } from '../infrastructure/tmdb-radar';
import { bold, rich, type Piece } from './ask/rich';
import { logCallbackFailure } from './callback-feedback';
import { pagedList } from './paged-list';
import { isMessageNotModified } from './telegram-messages';
import type { TelegramApi } from './types';

/** Di solito fino a tre chiamate per serie; ogni esecuzione ne ha 50 e pochi millisecondi. */
const BATCH = 10;
/** Dopo un errore: poche serie con centinaia di episodi possono aver finito le chiamate. */
const CAREFUL_BATCH = 3;
const PARALLEL = 5;
const RETRY_MS = 10_000;
const MAX_FAILURES = 3;
/** Telegram limita le modifiche ravvicinate nello stesso canale. */
const SHOW_MS = 5_000;
/** Due righe per serie: così una pagina resta sotto i 4096 caratteri. */
const PAGE = 15;
const MAX_TITLE = 60;

const lists = {
  recent: {
    title: 'Episodi nuovi che non hai su Plex',
    icon: '🔎',
    page: '',
    names: { seasons: '🆕 Stagioni nuove', episodes: '▶️ Episodi nuovi' },
  },
  old: {
    title: 'Serie finite, incomplete su Plex',
    icon: '📼',
    page: 'f',
    names: { seasons: '📦 Stagioni che mancano', episodes: '⏹️ Ultimi episodi che mancano' },
  },
};

const groupsOf = (names: Pick<Record<NewsGroup, string>, 'seasons' | 'episodes'>) =>
  Object.entries({ ...names, other: '❓ Da guardare a mano', unknown: '⚠️ Non controllate' });

/** `new` scrive un messaggio a parte, così l'elenco da cui si parte resta dov'è. */
export const startButton = (text: string, action: 'go' | 'new' = 'go'): InlineKeyboardButton => ({
  text,
  callback_data: `ne:${action}`,
});

const unknown = (detail: string) => ({ group: 'unknown' as const, detail, last: '' });

const nameOf = ({ title, year, imdb, tmdb }: PlexShow): Pick<ListedSeries, 'title' | 'url'> => ({
  title: `${singleLine(title, MAX_TITLE) || 'Senza titolo'}${year ? ` (${year})` : ''}`,
  ...(imdb
    ? { url: formatItalianImdbUrl(imdb) }
    : tmdb
      ? { url: `https://www.themoviedb.org/tv/${tmdb}?language=it-IT` }
      : {}),
});

const go = (text: string, target: string | number) => ({ text, callback_data: `ne:${target}` });

const resultPage = (all: ListedSeries[], wanted = 0, old = false) => {
  const { title, icon, page, names } = lists[old ? 'old' : 'recent'];
  const found = all.filter((item) => Boolean(item.old) === old);
  const groups = groupsOf(names).map(([group, name]): [string, Piece[][]] => [
    name,
    found
      .filter((item) => item.group === group)
      .toSorted((a, b) => b.last.localeCompare(a.last))
      .map((item) => [{ text: item.title, url: item.url }, `\n${item.detail}`]),
  ]);
  const missing = found.some(({ group }) => group !== 'unknown');
  const { pieces, turn } = pagedList({
    icon: missing ? icon : '✅',
    title: missing ? title : 'Non manca niente',
    groups,
    size: PAGE,
    wanted,
    go: (text, number) => go(text, `${page}${number}`),
  });
  const finished = all.filter((item) => item.old).length;
  return {
    pieces: [
      ...pieces,
      ...(missing
        ? []
        : [
            '\n\nLe serie ancora in corso che ho controllato hanno su Plex gli ultimi episodi usciti.',
          ]),
      '\n\nDate del paese d’origine; in italiano possono arrivare più tardi. Dati TMDB.',
    ],
    keyboard: [
      ...turn,
      ...(old
        ? [[go('↩️ Torna agli episodi nuovi', 0)]]
        : finished
          ? [[go(`📼 Serie finite incomplete, ${finished}`, 'f0')]]
          : []),
      [startButton('🔄 Rifai il controllo')],
    ],
  };
};

const progress = ({ shows, total }: Pick<NewEpisodesRun, 'shows' | 'total'>): Piece[] => [
  '🔎 ',
  bold('Cerco gli episodi nuovi'),
  shows
    ? `\n\nControllate ${total - shows.length} serie su ${total}.`
    : '\n\nLeggo le serie da Plex.',
  '\nDi solito ci vuole meno di un minuto; il risultato arriva in questo messaggio.',
];

const problems = {
  off: [
    'TMDB è spento',
    'Senza non posso sapere quali episodi sono usciti. Puoi riaccenderlo da /credits.',
  ],
  plex: [
    'Plex non risponde',
    'Non posso sapere quali episodi ci sono. Riprova quando è di nuovo acceso.',
  ],
  stuck: ['Il controllo si è interrotto', 'Non sono riuscito a finirlo. Riprova più tardi.'],
  tmdb: ['TMDB non risponde', 'Non posso sapere quali episodi sono usciti. Riprova più tardi.'],
} as const;

export interface NewEpisodesOptions {
  store: SqlNewEpisodes;
  tmdb: Pick<TmdbSwitch, 'enabled'>;
  catalog: Pick<RadarCatalog, 'findSeries' | 'progress'>;
  shows: () => Promise<PlexShow[]>;
  /** Gli episodi di una serie su Plex; `undefined` se la scheda non si legge. */
  episodes: (keys: string[]) => Promise<PlexSeasons | undefined>;
  /** Chiede un'esecuzione a parte, con le sue chiamate. */
  schedule: () => Promise<void>;
  now?: () => number;
}

/** Cerca, quando glielo chiedono, che cosa è uscito dopo l'ultimo episodio su Plex. */
export class NewEpisodes {
  private readonly now: () => number;

  constructor(
    private readonly options: NewEpisodesOptions,
    private readonly api: TelegramApi,
    private readonly adminChannel: string
  ) {
    this.now = options.now ?? Date.now;
  }

  due(): boolean {
    this.options.store.forgetOld(this.now());
    return Boolean(this.options.store.run);
  }

  /** `false` se un controllo è già in corso. Senza `message` ne scrive uno nuovo. */
  async start(message?: number): Promise<boolean> {
    const { store, schedule } = this.options;
    const running = Boolean(store.run);
    if (!running) {
      const run = { total: 0, found: [], failures: 0, shownAt: this.now() };
      if (message === undefined) {
        const sent = await this.api.sendMessage(this.adminChannel, ...this.content(progress(run)));
        store.run = { ...run, message: sent.message_id };
      } else {
        await this.edit(message, progress(run));
        store.run = { ...run, message };
      }
    }
    await schedule();
    return !running;
  }

  /** `false` se quel messaggio non è l'ultimo risultato. */
  async turn(message: number, page: number, old: boolean): Promise<boolean> {
    const { result } = this.options.store;
    if (result?.message !== message) {
      return false;
    }
    await this.show(result, page, old);
    return true;
  }

  /** Fa un pezzo del lavoro. Restituisce fra quanti millisecondi continuare, se serve. */
  async run(): Promise<number | undefined> {
    const { store, tmdb } = this.options;
    const { run } = store;
    if (!run) {
      return undefined;
    }
    if (run.failures >= MAX_FAILURES) {
      return this.stop(run, 'stuck');
    }
    // Si conta prima: un'esecuzione interrotta da Cloudflare non passa dal catch.
    const failures = run.failures + 1;
    store.run = { ...run, failures };
    try {
      if (!(await tmdb.enabled())) {
        return await this.stop(run, 'off');
      }
      if (run.shows && !run.shows.length) {
        const result = { message: run.message, at: this.now(), found: run.found };
        await this.show(result);
        store.result = result;
        store.run = undefined;
        return undefined;
      }
      store.run = await this.showProgress({ ...(await this.step(run)), failures: 0 });
      return 0;
    } catch (error) {
      logCallbackFailure('new-episodes', error);
      if (failures < MAX_FAILURES) {
        return RETRY_MS;
      }
      return this.stop(run, error instanceof PlexClientError ? 'plex' : 'tmdb');
    }
  }

  private async step(run: NewEpisodesRun): Promise<NewEpisodesRun> {
    if (!run.shows) {
      const shows = await this.options.shows();
      return { ...run, shows, total: shows.length };
    }
    const batch = run.failures ? CAREFUL_BATCH : BATCH;
    const found: ListedSeries[] = [];
    await runWithConcurrency(
      run.shows.slice(0, batch).map((show) => async () => {
        const news = await this.check(show);
        if (news) {
          found.push({ ...nameOf(show), ...news });
        }
      }),
      PARALLEL
    );
    return { ...run, shows: run.shows.slice(batch), found: [...run.found, ...found] };
  }

  private async check(show: PlexShow) {
    const { catalog, episodes } = this.options;
    const tmdb = show.tmdb ?? (show.imdb && (await catalog.findSeries(show.imdb)));
    const known = tmdb ? await catalog.progress(tmdb) : undefined;
    if (!known) {
      return unknown('su TMDB non trovo i suoi episodi');
    }
    // L'elenco delle stagioni di Plex non dice quanti episodi hanno.
    const onPlex = await episodes(show.keys);
    if (!onPlex || !Object.keys(onPlex).length) {
      return unknown('Plex non mostra i suoi episodi');
    }
    const today = romeDay(new Date(this.now()));
    const news = findNews(onPlex, known, today);
    return news && { ...news, old: isOld(known, today) };
  }

  private async showProgress(run: NewEpisodesRun): Promise<NewEpisodesRun> {
    if (this.now() - run.shownAt < SHOW_MS) {
      return run;
    }
    try {
      await this.edit(run.message, progress(run));
    } catch (error) {
      // Il lavoro fatto conta più dell'avanzamento.
      logCallbackFailure('new-episodes', error);
    }
    return { ...run, shownAt: this.now() };
  }

  private async stop({ message }: NewEpisodesRun, problem: keyof typeof problems) {
    this.options.store.run = undefined;
    const [title, text] = problems[problem];
    try {
      await this.edit(message, ['⚠️ ', bold(title), `\n\n${text}`], [[startButton('🔄 Riprova')]]);
    } catch (error) {
      logCallbackFailure('new-episodes', error);
    }
    return undefined;
  }

  private async show(
    { message, found }: NewEpisodesResult,
    page?: number,
    old?: boolean
  ): Promise<void> {
    const { pieces, keyboard } = resultPage(found, page, old);
    await this.edit(message, pieces, keyboard);
  }

  private content(pieces: Piece[], inline_keyboard: InlineKeyboardButton[][] = []) {
    const { text, entities } = rich(pieces);
    const reply_markup: InlineKeyboardMarkup = { inline_keyboard };
    return [text, { entities, link_preview_options: { is_disabled: true }, reply_markup }] as const;
  }

  private async edit(message: number, pieces: Piece[], keyboard?: InlineKeyboardButton[][]) {
    try {
      await this.api.editMessageText(this.adminChannel, message, ...this.content(pieces, keyboard));
    } catch (error) {
      if (!isMessageNotModified(error)) {
        throw error;
      }
    }
  }
}
