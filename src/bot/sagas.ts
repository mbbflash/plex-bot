import { romeDay } from '../domain/calendar-day';
import type { Saga } from '../domain/sagas';
import type { SagasRun, SqlSagas } from '../infrastructure/sql-sagas';
import { bold, type Piece } from './ask/rich';
import { logCallbackFailure } from './callback-feedback';
import { ChannelList } from './channel-list';
import { sagasButton, sagasScreen, type SagasView } from './sagas-view';
import type { TelegramApi } from './types';

/** Wikidata conta il tempo di calcolo al minuto: riprovare subito non servirebbe. */
const RETRY_MS = 60_000;
const MAX_FAILURES = 3;

const searching: Piece[] = [
  '🧩 ',
  bold('Cerco seguiti e spin-off'),
  '\n\nParto dai film e dalle serie che hai su Plex. Di solito ci vuole un minuto o due; il risultato arriva in questo messaggio.',
];

const problems = {
  plex: [
    'Plex non risponde',
    'Non posso sapere quali titoli ci sono. Riprova quando è di nuovo acceso.',
  ],
  wikidata: [
    'Wikidata non risponde',
    'Non posso sapere quali titoli sono collegati. Riprova più tardi.',
  ],
} as const;

export interface SagasOptions {
  store: SqlSagas;
  source: { missing(library: ReadonlySet<string>, today: string): Promise<Saga[]> };
  /** I codici IMDb su Plex; `undefined` se manca una lettura recente. */
  library: () => ReadonlySet<string> | undefined;
  /** Chiede un'esecuzione a parte, con le sue chiamate. */
  schedule: () => Promise<void>;
  now?: () => number;
}

/** Cerca, quando glielo chiedono, che cosa manca delle saghe presenti su Plex. */
export class Sagas {
  private readonly list: ChannelList;

  constructor(
    private readonly options: SagasOptions,
    api: TelegramApi,
    adminChannel: string
  ) {
    this.list = new ChannelList(api, adminChannel);
  }

  due(): boolean {
    return Boolean(this.options.store.run);
  }

  /** `false` se un controllo è già in corso. Senza `message` ne scrive uno nuovo. */
  async start(message?: number): Promise<boolean> {
    const { store, schedule } = this.options;
    const running = this.due();
    if (!running) {
      if (message !== undefined) {
        await this.list.edit(message, searching);
      }
      store.run = { message: message ?? (await this.list.send(searching)), failures: 0 };
    }
    await schedule();
    return !running;
  }

  /** `false` se quel messaggio non è l'ultimo risultato. */
  async show(message: number, view: SagasView): Promise<boolean> {
    const { store } = this.options;
    const { result } = store;
    if (result?.message !== message || this.due()) {
      return false;
    }
    const { pieces, keyboard } = sagasScreen(result, store.hidden(), view);
    await this.list.edit(message, pieces, keyboard);
    return true;
  }

  /** Nasconde o fa tornare un titolo o una saga del risultato mostrato. */
  async hide(message: number, view: SagasView, id: string, hidden: boolean): Promise<boolean> {
    const { store } = this.options;
    if (store.result?.message !== message || this.due()) {
      return false;
    }
    store.hide(id, hidden);
    return this.show(message, view);
  }

  /** Fa tutto il controllo. Restituisce fra quanti millisecondi riprovare, se serve. */
  async run(): Promise<number | undefined> {
    const { store, source, library, now = Date.now } = this.options;
    const { run } = store;
    if (!run) {
      return undefined;
    }
    if (run.failures >= MAX_FAILURES) {
      return this.stop(run, 'wikidata');
    }
    // Si conta prima: un'esecuzione interrotta da Cloudflare non passa dal catch.
    const failures = run.failures + 1;
    store.run = { ...run, failures };
    const owned = library();
    if (!owned?.size) {
      return this.stop(run, 'plex');
    }
    try {
      const day = romeDay(new Date(now()));
      const result = { message: run.message, day, sagas: await source.missing(owned, day) };
      const { pieces, keyboard } = sagasScreen(result, store.hidden(), { screen: 'list', page: 0 });
      await this.list.edit(run.message, pieces, keyboard);
      store.result = result;
      store.run = undefined;
      return undefined;
    } catch (error) {
      logCallbackFailure('sagas', error);
      return failures < MAX_FAILURES ? RETRY_MS : this.stop(run, 'wikidata');
    }
  }

  private async stop({ message }: SagasRun, problem: keyof typeof problems): Promise<undefined> {
    this.options.store.run = undefined;
    const [title, text] = problems[problem];
    try {
      const retry = [[sagasButton('🔄 Riprova')]];
      await this.list.edit(message, ['⚠️ ', bold(title), `\n\n${text}`], retry);
    } catch (error) {
      logCallbackFailure('sagas', error);
    }
  }
}
