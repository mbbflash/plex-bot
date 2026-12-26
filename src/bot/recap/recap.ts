import { GrammyError } from 'grammy';
import type { InlineKeyboardMarkup } from 'grammy/types';
import {
  findNews,
  knownSince,
  newsTotal,
  type LibraryReading,
  type LibraryTitle,
} from '../../domain/recap-news';
import {
  fromDate,
  newsSummary,
  recapMessages,
  type RecapMessage,
  type RecapWords,
} from '../../domain/recap-text';
import { monthNumber, romeDate } from '../../domain/rome-date';
import { serializeBotUpdate } from '../../domain/serial-queue';
import type { RecapDraft, SqlRecap } from '../../infrastructure/sql-recap';
import { logCallbackFailure } from '../callback-feedback';
import type { TelegramApi } from '../types';

/** Le 18 del primo del mese, ora italiana. */
const HOUR = 18;
/** Con meno aggiunte si aspetta il mese dopo, ma non più di tre mesi. */
const ENOUGH = 10;
const PATIENCE_MONTHS = 3;
/** Molte più del solito: può essere una libreria riletta male. */
const UNUSUAL = 60;
/** Oltre, l'anteprima riempirebbe il canale e di certo non è un mese di aggiunte. */
const TOO_MANY = 400;

export interface RecapOptions {
  store: SqlRecap;
  /** Il canale di chi guarda Plex; ci scrive solo il pulsante «Pubblica». */
  channel: string;
  words: RecapWords;
  /** Copertine per mese, da 1 a 12; la 0 non nomina nessun mese. Vuoto se manca il disegno. */
  covers: string[];
  /** Da quando contare le aggiunte la prima volta; senza, da adesso. */
  since?: number;
  library: () => Promise<LibraryReading>;
  /** Chiede un'esecuzione a parte: leggere Plex non deve far aspettare chi usa il bot. */
  schedule: () => Promise<void>;
  now?: () => number;
}

export const draftButtons = (id: string): InlineKeyboardMarkup => ({
  inline_keyboard: [
    [{ text: '✅ Pubblica nel canale', callback_data: `rc:go:${id}` }],
    [{ text: 'Non ora', callback_data: `rc:no:${id}` }],
    [{ text: 'Non annunciare mai questi titoli', callback_data: `rc:skip:${id}` }],
  ],
});

const warned = (warnings: string[]) => warnings.map((text) => `\n\n⚠️ ${text}`).join('');

export class Recap {
  readonly store: SqlRecap;
  private readonly now: () => number;

  constructor(
    private readonly options: RecapOptions,
    private readonly api: TelegramApi,
    private readonly adminChannel: string
  ) {
    this.store = options.store;
    this.now = options.now ?? Date.now;
  }

  /** Costa una lettura del database: si può chiedere a ogni giro. */
  due(): boolean {
    const date = romeDate(this.now());
    return (
      this.store.asked ||
      (monthNumber(date) > this.store.checkedMonth && (date.day > 1 || date.hour >= HOUR))
    );
  }

  async ask(): Promise<void> {
    this.store.asked = true;
    await this.options.schedule();
  }

  /** Non pubblica mai: al massimo mostra un'anteprima nel canale di chi gestisce il bot. */
  async run(): Promise<void> {
    if (!this.due()) {
      return;
    }
    let reading: LibraryReading;
    try {
      reading = await this.options.library();
    } catch (error) {
      logCallbackFailure('recap-library', error);
      // Il controllo del mese riprova da solo al prossimo giro; chi ha scritto /recap va avvisato.
      if (this.store.asked) {
        this.store.asked = false;
        await this.tell(
          'Non riesco a leggere Plex, quindi niente recap per ora. Riprova più tardi.'
        );
      }
      return;
    }
    await serializeBotUpdate(() => this.prepare(reading));
  }

  private async prepare({ titles, warnings }: LibraryReading): Promise<void> {
    const { store } = this;
    const now = this.now();
    const month = monthNumber(romeDate(now));
    const { asked } = store;
    // Al primo giro si fissa solo il punto di partenza.
    const monthly = store.checkedMonth > 0 && month > store.checkedMonth;
    const since = await this.start(titles, now);
    const news = findNews(titles, store.known()!);
    const total = newsTotal(news);
    const waited = month - monthNumber(romeDate(since));
    const enough = total >= ENOUGH || (total > 0 && waited >= PATIENCE_MONTHS);
    if (asked && !total) {
      await this.tell(
        `Su Plex non è arrivato niente di nuovo ${fromDate(since)}.${warned(warnings)}`
      );
    } else if (asked || (monthly && enough)) {
      const words = this.options.words;
      await this.preview(
        {
          id: now.toString(36),
          messages: total > TOO_MANY ? [] : recapMessages(news, words, { from: since, now }),
          keys: news.keys,
          total,
          until: now,
          sent: 0,
        },
        newsSummary(news),
        warnings
      );
    }
    // Solo adesso: se l'anteprima non è partita, il prossimo giro la rifà.
    store.asked = false;
    store.checkedMonth = month;
  }

  /** La prima volta ricorda ciò che c'è già: da lì in poi conta solo quello che si aggiunge. */
  private async start(titles: LibraryTitle[], now: number): Promise<number> {
    const saved = await this.store.since();
    const since = saved ?? this.options.since ?? now;
    if (!this.store.known()) {
      this.store.remember(knownSince(titles, since));
    }
    if (saved === undefined) {
      await this.store.setSince(since);
    }
    return since;
  }

  private async preview(draft: RecapDraft, summary: string, notes: string[]): Promise<void> {
    if (!draft.messages.length) {
      this.store.draft = draft;
      await this.tell(
        `⚠️ Su Plex risultano ${draft.total} aggiunte. Sono troppe per essere vere, quindi non preparo il recap.\n\nSe hai rifatto una libreria, premi il pulsante e riparto da quello che c’è adesso.`,
        { inline_keyboard: draftButtons(draft.id).inline_keyboard.slice(1) }
      );
      return;
    }
    const previous = this.store.draft;
    for (const message of draft.messages) {
      await this.send(this.adminChannel, message);
    }
    const warnings = [
      ...notes,
      ...(draft.total > UNUSUAL
        ? ['Sono molte più del solito. Controlla che siano davvero nuove prima di pubblicare.']
        : []),
      ...(previous?.sending || previous?.sent
        ? ['L’ultima pubblicazione si è interrotta. Guarda nel canale che cosa è già uscito.']
        : []),
    ];
    // La bozza vale dal momento in cui i pulsanti possono usarla.
    this.store.draft = draft;
    await this.tell(
      `👆 Anteprima del recap; ${summary}. Nel canale non è ancora uscito questo recap.${warned(warnings)}`,
      draftButtons(draft.id)
    );
  }

  /**
   * Il testo da mostrare al posto dei pulsanti, e se servono ancora. Dopo un errore la bozza resta
   * bloccata finché chi ha premuto non ha letto cosa è successo: vedi `unlock`.
   */
  async publish(draft: RecapDraft): Promise<{ text: string; done: boolean }> {
    const { store } = this;
    // Il bot si è fermato durante un invio: forse è uscito, e solo una persona può vederlo.
    if (draft.sending) {
      return {
        done: false,
        text: 'Mi sono interrotto mentre pubblicavo. Guarda nel canale; se il recap manca, premi di nuovo Pubblica. Se c’è già, premi "Non annunciare mai questi titoli".',
      };
    }
    let { sent } = draft;
    try {
      while (sent < draft.messages.length) {
        store.draft = { ...draft, sent, sending: true };
        await this.send(this.options.channel, draft.messages[sent]);
        sent += 1;
      }
    } catch (error) {
      logCallbackFailure('recap-publish', error);
      const refused = error instanceof GrammyError;
      return {
        done: false,
        text: refused
          ? 'Telegram non mi ha fatto scrivere nel canale. Controlla che il bot ne sia amministratore e possa pubblicare messaggi, poi premi di nuovo Pubblica.'
          : 'Telegram non ha confermato l’invio. Guarda nel canale; se il messaggio manca, premi di nuovo Pubblica. Se c’è già, premi "Non annunciare mai questi titoli".',
      };
    }
    await this.close(draft);
    return { done: true, text: `✅ Recap pubblicato, ${draft.total} aggiunte.` };
  }

  /** Telegram riconsegna un tocco fallito: senza il blocco uscirebbe una seconda copia da sola. */
  unlock(): void {
    const { draft } = this.store;
    if (draft?.sending) {
      this.store.draft = { ...draft, sending: false };
    }
  }

  /** Il recap successivo riparte da qui, che questo sia uscito o sia stato scartato. */
  async close(draft: RecapDraft): Promise<void> {
    this.store.remember(draft.keys);
    this.store.draft = undefined;
    await this.store.setSince(draft.until);
  }

  /** Se Telegram non riesce a prendere la copertina, il recap resta un testo. */
  private async send(chat: string, { text, entities, cover }: RecapMessage): Promise<void> {
    const image = cover === undefined ? undefined : this.options.covers[cover];
    if (image) {
      try {
        await this.api.sendPhoto(chat, image, { caption: text, caption_entities: entities });
        return;
      } catch (error) {
        if (!(error instanceof GrammyError && error.error_code === 400)) {
          throw error;
        }
      }
    }
    await this.api.sendMessage(chat, text, {
      entities,
      link_preview_options: { is_disabled: true },
    });
  }

  private async tell(text: string, reply_markup?: InlineKeyboardMarkup): Promise<void> {
    await this.api.sendMessage(this.adminChannel, text, { reply_markup });
  }
}
