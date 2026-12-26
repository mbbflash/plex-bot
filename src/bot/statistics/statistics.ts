import { InputFile } from 'grammy';
import { nextNight } from '../../domain/night';
import { addSeen, type Viewing } from '../../domain/viewing';
import { DAY_MS, periodDays, summarizeViewings, type Period } from '../../domain/viewing-stats';
import type { PlexViewing } from '../../infrastructure/plex-viewing';
import type { SqlViewing } from '../../infrastructure/sql-viewing';
import { rich } from '../ask/rich';
import { logCallbackFailure } from '../callback-feedback';
import type { TelegramApi } from '../types';
import { statisticsScreen, type StatisticsView } from './texts';
import { tidyFile } from './tidy';

/** Una lettura lenta non fa aspettare nessuno, ma deve finire. */
const READ_MS = 120_000;
/** Pagine da mille per esecuzione: ne ha 50 di chiamate, e servono anche alla libreria. */
const CATCH_UP_PAGES = 30;
const YEAR_PAGES = 20;
/** Se Plex non risponde più, i dati delle persone non restano qui per sempre. */
const KEEP_DAYS = 30;

export interface StatisticsOptions {
  store: SqlViewing;
  source: PlexViewing;
  /** Identificativi IMDb dei titoli chiesti al bot e non rifiutati. */
  requested: () => Promise<Set<string>>;
  /** Chiede un'esecuzione a parte: leggere Plex non deve far aspettare chi usa il bot. */
  schedule: () => Promise<void>;
  now?: () => number;
}

const dayKey = (time: number) => new Date(time).toISOString().slice(0, 10);

export class Statistics {
  private readonly now: () => number;

  constructor(
    private readonly options: StatisticsOptions,
    private readonly api: TelegramApi,
    private readonly adminChannel: string
  ) {
    this.now = options.now ?? Date.now;
  }

  due(): boolean {
    const { store } = this.options;
    return store.asked || this.now() >= nextNight(store.summary?.readAt ?? 0);
  }

  /** Una volta a notte. `true` se la cronologia è lunga e conviene richiamarlo subito. */
  async run(): Promise<boolean> {
    const { store } = this.options;
    if (!this.due()) {
      return false;
    }
    try {
      const signal = AbortSignal.timeout(READ_MS);
      if (await this.catchUp(signal)) {
        return true;
      }
      await this.summarize(signal);
    } catch (error) {
      logCallbackFailure('statistics', error);
      if ((store.summary?.readAt ?? Infinity) < this.now() - KEEP_DAYS * DAY_MS) {
        store.summary = undefined;
      }
      // Il giro notturno riprova da solo; chi ha scritto il comando va avvisato.
      if (store.asked) {
        store.asked = false;
        await this.tell('Non riesco a leggere le visioni da Plex. Riprova più tardi.');
      }
      return false;
    }
    if (store.asked) {
      await this.open();
      store.asked = false;
    }
    return false;
  }

  /** Quante persone guardano insieme: Plex non lo conserva, quindi si guarda ogni 5 minuti. */
  async sample(): Promise<void> {
    try {
      const { watching, converting } = await this.options.source.now();
      if (watching) {
        this.options.store.addLoad(dayKey(this.now()), watching, converting);
      }
    } catch (error) {
      logCallbackFailure('plex-load', error);
    }
  }

  /** Risponde a `/statistiche` con un messaggio nuovo. */
  async open(): Promise<void> {
    const { store } = this.options;
    if (!store.summary) {
      store.asked = true;
      await this.options.schedule();
      await this.tell(
        'Leggo le visioni da Plex per la prima volta. Tra poco trovi qui le statistiche.'
      );
      return;
    }
    const { text, options } = await this.screen('h', 'm');
    await this.api.sendMessage(this.adminChannel, text, options);
  }

  /** Il testo di una schermata; quando manca il riepilogo non ci sono pulsanti che la chiedano. */
  async screen(view: Exclude<StatisticsView, 'f'>, period: Period) {
    const { store } = this.options;
    const summary = store.summary!;
    const live =
      view === 'h'
        ? {
            watching: await this.watching(),
            load: store.load(dayKey(summary.readAt - periodDays[period] * DAY_MS)),
          }
        : {};
    const { pieces, keyboard } = statisticsScreen(summary, view, period, live);
    const { text, entities } = rich(pieces);
    return {
      text,
      options: {
        entities,
        reply_markup: keyboard,
        link_preview_options: { is_disabled: true },
      },
    };
  }

  async sendLists(): Promise<void> {
    // L'inizio dice a Windows che il testo ha gli accenti.
    const content = new TextEncoder().encode(`\ufeff${tidyFile(this.options.store.summary!)}`);
    await this.api.sendDocument(this.adminChannel, new InputFile(content, 'da-sistemare.txt'));
  }

  get ready(): boolean {
    return Boolean(this.options.store.summary);
  }

  private async watching(): Promise<number | undefined> {
    try {
      return (await this.options.source.now()).watching;
    } catch {
      return undefined;
    }
  }

  /** Aggiorna i titoli visti almeno una volta; la prima volta parte dalla cronologia più vecchia. */
  private async catchUp(signal: AbortSignal): Promise<boolean> {
    const { store, source } = this.options;
    const { titles, until } = store.seen();
    let start = 0;
    let last = until;
    let more = true;
    let pages = 0;
    while (more && pages < CATCH_UP_PAGES) {
      const page = await source.page(until, 'asc', start, signal);
      addSeen(titles, page.viewings);
      start += page.rows;
      last = Math.max(last, page.last);
      ({ more } = page);
      pages += 1;
    }
    // Se restano pagine ma la data non avanza, si va oltre: ripartire da lì non finirebbe mai.
    store.saveSeen(titles, more && last === until ? until + 1_000 : Math.min(last, this.now()));
    // Il riepilogo ha bisogno di molte chiamate: dopo una lettura lunga tocca alla prossima.
    return pages > 1;
  }

  private async summarize(signal: AbortSignal): Promise<void> {
    const { store, source, requested } = this.options;
    const now = this.now();
    const viewings: Viewing[] = [];
    let start = 0;
    let more = true;
    for (let page = 0; more && page < YEAR_PAGES; page += 1) {
      const read = await source.page(now - periodDays.y * DAY_MS, 'desc', start, signal);
      viewings.push(...read.viewings);
      start += read.rows;
      ({ more } = read);
    }
    const library = await source.library(signal);
    const accounts = await source.accounts(signal);
    const { titles } = store.seen();
    // Una visione fatta senza rete può arrivare in ritardo, con una data già superata.
    addSeen(titles, viewings);
    store.summary = summarizeViewings({
      now,
      viewings,
      countedSince: more ? viewings.at(-1)?.at : undefined,
      library,
      accounts,
      seen: titles,
      requested: await requested(),
    });
    store.removeLoadBefore(dayKey(now - periodDays.y * DAY_MS));
  }

  private async tell(text: string): Promise<void> {
    await this.api.sendMessage(this.adminChannel, text);
  }
}
