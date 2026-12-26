/** L'ultima schermata aperta in una chat: solo quella ha ancora pulsanti o una domanda in sospeso. */
export interface OpenCard {
  message: number;
  /** Quando è comparsa, in millisecondi. */
  at: number;
  /** Vero se sotto il messaggio ci sono pulsanti da togliere quando arriva altro. */
  buttons: boolean;
  /** Testo della domanda a cui si risponde scrivendo. */
  prompt?: string;
  /** Per chi scrive "sì" o "no" invece di premere: che cosa farebbero i due pulsanti. */
  question?: { text: string; yes: string; no: string };
  /** Il messaggio con il titolo cercato, a cui la scheda risponde. */
  source?: { id: number; text: string };
}

export interface OpenCards {
  get(chat: number): OpenCard | undefined;
  set(chat: number, card: OpenCard): void;
}
