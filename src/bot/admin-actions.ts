import type { InlineKeyboardButton } from 'grammy/types';
import type { RequestRecord } from '../domain/request';
import { goalsFromCell } from '../domain/episode-goals';

export type AdminAction = 'stall' | 'success' | 'deny';
const actions = { w: 'stall', s: 'success', d: 'deny', b: 'back' } as const;
const uuid = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';

/**
 * Un rifiuto senza `scope` è la domanda, con `scope` la risposta. `stall`, `success` e `deny` stanno
 * sulle schede del bot precedente ancora aperte; si tolgono quando nessuna richiesta di prima del
 * 27 dicembre 2026 è più aperta, con `requestKeyFromLog` e `tests/imported-cards.test.ts`.
 */
export const parseAdminAction = (
  data: string
): { action: AdminAction | 'back'; requestId?: string; scope?: string } | undefined => {
  if (data === 'stall' || data === 'success' || data === 'deny') {
    return { action: data };
  }
  const match = data.match(new RegExp(`^rq:(${uuid}):(?:([wsb])|(d)(?::([0-9a-f]{12}))?)$`));
  return match
    ? {
        requestId: match[1],
        action: actions[(match[2] ?? match[3]) as keyof typeof actions],
        ...(match[4] ? { scope: match[4] } : {}),
      }
    : undefined;
};

/** Episodi precisi si possono aggiungere pochi per volta; più richieste generiche solo una a una. */
const goalChoice = (request: Pick<RequestRecord, 'episode_goals'>): string | undefined => {
  const goals = goalsFromCell(request.episode_goals);
  if (goals.some((goal) => !goal.generic && ['active', 'paused'].includes(goal.status))) {
    return '➕ Solo alcuni episodi';
  }
  return goals.length > 1 ? '👥 Vedi una per una' : undefined;
};

const button = (text: string, callback_data: string): InlineKeyboardButton.CallbackButton => ({
  text,
  callback_data,
});

/** "Rifiuta" sta da solo in fondo, lontano dagli altri. */
export const adminKeyboard = (request: Pick<RequestRecord, 'request_id' | 'episode_goals'>) => {
  const id = request.request_id;
  if (request.episode_goals && id) {
    const choice = goalChoice(request);
    return {
      reply_markup: {
        inline_keyboard: [
          [
            button('✅ Aggiunta tutta', `tg:${id}:all`),
            ...(choice ? [button(choice, `tg:${id}:pick`)] : []),
          ],
          [button('🔄 Controlla Plex', `tg:${id}:check`), button('⏸️ In attesa', `tg:${id}:pause`)],
          [button('❌ Rifiuta', `tg:${id}:deny`)],
        ],
      },
    };
  }
  return {
    reply_markup: {
      inline_keyboard: [
        [button('✅ Aggiunto', `rq:${id}:s`), button('⏸️ In attesa', `rq:${id}:w`)],
        [button('❌ Rifiuta', `rq:${id}:d`)],
      ],
    },
  };
};
