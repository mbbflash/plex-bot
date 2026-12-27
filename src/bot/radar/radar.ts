import type { InlineKeyboardMarkup } from 'grammy/types';
import {
  chooseWeek,
  isTimeFor,
  lastAppointment,
  weekFrom,
  type MonthNews,
  type RadarKind,
} from '../../domain/radar';
import { monthMessage, weekMessage, type RadarMessage } from '../../domain/radar-text';
import type { TmdbSwitch } from '../../domain/tmdb-switch';
import type { RadarList, RadarRun, SqlRadar } from '../../infrastructure/sql-radar';
import { logCallbackFailure } from '../callback-feedback';
import type { TelegramApi } from '../types';
import { collect, type RadarSources } from './collect';
import { listButtons } from './radar-buttons';

const RETRY_MS = 60_000;
/** Tentativi ravvicinati; poi un messaggio programmato riprova con il giro dei 30 minuti. */
const QUICK_FAILURES = 3;
const MAX_FAILURES = 12;

const kinds: RadarKind[] = ['week', 'month'];
const names: Record<RadarKind, string> = {
  week: 'le uscite della settimana',
  month: 'i titoli che mancano su Plex',
};

export interface RadarOptions extends Omit<RadarSources, 'now'> {
  tmdb: Pick<TmdbSwitch, 'enabled'>;
  /** Chiede un'esecuzione a parte, con le sue chiamate. */
  schedule: () => Promise<void>;
  now?: () => number;
}

/** Prepara a pezzi i due messaggi per chi gestisce il bot. Segnala soltanto, non aggiunge nulla. */
export class Radar {
  readonly store: SqlRadar;
  private readonly now: () => number;

  constructor(
    private readonly options: RadarOptions,
    private readonly api: TelegramApi,
    private readonly adminChannel: string
  ) {
    this.store = options.store;
    this.now = options.now ?? Date.now;
  }

  /** Costa poche letture del database: si può chiedere a ogni giro. */
  due(): boolean {
    return Boolean(this.store.run) || this.waiting() !== undefined;
  }

  /** `false` se TMDB è spento: chi ha scritto il comando lo sa subito. */
  async ask(kind: RadarKind): Promise<boolean> {
    if (!(await this.options.tmdb.enabled())) {
      return false;
    }
    this.store.ask(kind, true);
    await this.options.schedule();
    return true;
  }

  /** Fa un pezzo del lavoro. Restituisce fra quanti millisecondi continuare, se serve. */
  async run(): Promise<number | undefined> {
    const { store } = this;
    const waiting = this.waiting();
    if (!store.run && !waiting) {
      return undefined;
    }
    if (!(await this.options.tmdb.enabled())) {
      await this.stop();
      return undefined;
    }
    store.offTold = false;
    const run = store.run ?? this.begin(waiting!);
    try {
      const finished = await this.step(run);
      store.run = finished ? undefined : { ...run, failures: 0 };
    } catch (error) {
      logCallbackFailure('radar', error);
      return this.failed(run);
    }
    return this.due() ? 0 : undefined;
  }

  private waiting(): RadarKind | undefined {
    const { store } = this;
    return (
      kinds.find((kind) => store.asked(kind)) ??
      kinds.find((kind) => isTimeFor(kind, this.now(), store.done(kind)))
    );
  }

  private async stop(): Promise<void> {
    const { store } = this;
    store.run = undefined;
    kinds.filter((kind) => store.asked(kind)).forEach((kind) => store.ask(kind, false));
    if (!store.offTold) {
      await this.tell(
        'TMDB è spento, quindi non preparo più le uscite della settimana e i titoli che mancano su Plex. Per riaverli riaccendilo da /credits.'
      );
      store.offTold = true;
    }
  }

  private begin(kind: RadarKind): RadarRun {
    const { store } = this;
    const now = this.now();
    const asked = store.asked(kind);
    const run: RadarRun = {
      kind,
      asked,
      ...(asked ? {} : { appointment: lastAppointment(kind, now) }),
      ...weekFrom(now),
      failures: 0,
      listed: false,
      series: [],
      films: [],
      owned: [],
      wanted: [],
      week: [],
      month: { series: [], films: [], cinema: [] },
    };
    store.run = run;
    if (asked) {
      store.ask(kind, false);
    }
    return run;
  }

  private async failed(run: RadarRun): Promise<number | undefined> {
    const { store } = this;
    // Si riparte dall'ultimo pezzo riuscito, non da quello lasciato a metà.
    const saved = store.run ?? run;
    const failures = saved.failures + 1;
    if (failures < (run.asked ? QUICK_FAILURES : MAX_FAILURES)) {
      store.run = { ...saved, failures };
      return failures < QUICK_FAILURES ? RETRY_MS : undefined;
    }
    store.run = undefined;
    if (run.appointment) {
      store.markDone(run.kind, run.appointment);
    }
    await this.tell(
      `Non sono riuscito a preparare ${names[run.kind]}; TMDB non risponde o non ho una lettura recente di Plex. Puoi riprovare con ${run.kind === 'week' ? '/uscite' : '/tendenze'}.`
    );
    return undefined;
  }

  /** `true` quando il messaggio è partito. */
  private async step(run: RadarRun): Promise<boolean> {
    const sources = { ...this.options, now: this.now() };
    if (await collect(run, sources)) {
      return false;
    }
    if (run.kind === 'week') {
      const hidden = [...this.store.hidden()].filter((key) => key.startsWith('s'));
      const ownership = {
        owned: new Set(run.owned),
        wanted: new Set(run.wanted),
        hidden: new Set(hidden.map((key) => Number(key.slice(1)))),
      };
      await this.send(weekMessage(chooseWeek(run.week, ownership, run)));
    } else {
      await this.sendMonth(run.month);
    }
    this.close(run);
    return true;
  }

  private async sendMonth(month: MonthNews): Promise<void> {
    const list: RadarList = {
      id: this.now().toString(36),
      items: [
        ...month.series.map(({ tmdb, title }) => ({ key: `s${tmdb}`, title })),
        ...month.films.map(({ tmdb, title }) => ({ key: `m${tmdb}`, title })),
      ],
    };
    const any = list.items.length > 0;
    await this.send(monthMessage(month), any ? listButtons(list) : undefined);
    if (any) {
      this.store.list = list;
    }
  }

  /** Solo dopo l'invio: se Telegram non risponde, il pezzo finale si ripete. */
  private close({ kind, appointment }: RadarRun): void {
    if (appointment) {
      this.store.markDone(kind, appointment);
    }
  }

  private async send(
    { text, entities }: RadarMessage,
    reply_markup?: InlineKeyboardMarkup
  ): Promise<void> {
    await this.api.sendMessage(this.adminChannel, text, {
      entities,
      reply_markup,
      link_preview_options: { is_disabled: true },
    });
  }

  private async tell(text: string): Promise<void> {
    await this.api.sendMessage(this.adminChannel, text);
  }
}
