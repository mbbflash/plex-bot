import type { InlineKeyboardButton } from 'grammy/types';
import type { RequestRecord } from '../domain/request';
import { bold } from './ask/rich';
import { requestCard, type AdminCard } from './request-log-view';
import { adminScope } from './tv-admin-view';

/** Poche cifre bastano a riconoscere una scheda cambiata e stanno nei 64 byte di un pulsante. */
const scopeOf = (request: RequestRecord): string => adminScope(request).slice(0, 12);

/**
 * "Rifiuta" chiede conferma, perché avvisa subito le persone. Il sì porta l'impronta della richiesta
 * mostrata: se intanto qualcuno si è aggiunto, o un altro amministratore l'ha gestita, non vale più.
 */
export const isSameRequest = (request: RequestRecord, scope: string | undefined): boolean =>
  scope === scopeOf(request);

/**
 * "Indietro" sta in fondo, dove prima c'era "Rifiuta": un doppio tocco finisce lì e non conferma.
 */
export const declineKeyboard = (
  yes: InlineKeyboardButton,
  back: string
): InlineKeyboardButton[][] => [[yes], [{ text: '⬅️ Indietro', callback_data: back }]];

export const declineQuestion = (
  request: RequestRecord
): { card: AdminCard; keyboard: InlineKeyboardButton[][] } => {
  const id = request.request_id!;
  const [decline, back] = request.episode_goals
    ? [`tg:${id}:deny`, `tg:${id}:back`]
    : [`rq:${id}:d`, `rq:${id}:b`];
  return {
    card: requestCard(request, [
      bold('Vuoi rifiutarla?'),
      '\nLo scrivo subito a chi l’ha chiesta e non si può annullare.',
    ]),
    keyboard: declineKeyboard(
      { text: '❌ Sì, rifiuta', callback_data: `${decline}:${scopeOf(request)}` },
      back
    ),
  };
};

export const ALREADY_CLOSED = 'Era già chiusa, non ho cambiato nulla.';
export const CHANGED = 'Intanto è cambiata. Rileggila e, se serve, premi di nuovo.';
export const TOLD = 'Fatto, lo dico a chi l’ha chiesto.';
