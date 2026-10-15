import type { RequestRecord } from '../domain/request';
import { goalsFromCell } from '../domain/episode-goals';

export type AdminAction = 'stall' | 'success' | 'deny';
const shortActions = { stall: 'w', success: 's', deny: 'd' } as const;
const buttons: { text: string; action: AdminAction }[] = [
  { text: 'AGGIUNTO', action: 'success' },
  { text: 'IN ATTESA', action: 'stall' },
  { text: 'DECLINA', action: 'deny' },
];
const uuid = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';

export const parseAdminAction = (
  data: string
): { action: AdminAction; requestId?: string } | undefined => {
  if (data === 'stall' || data === 'success' || data === 'deny') {
    return { action: data };
  }
  const match = data.match(new RegExp(`^rq:(${uuid}):(w|s|d)$`));
  return match
    ? {
        requestId: match[1],
        action: match[2] === 'w' ? 'stall' : match[2] === 's' ? 'success' : 'deny',
      }
    : undefined;
};

export const adminKeyboard = (request: Pick<RequestRecord, 'request_id' | 'episode_goals'>) => ({
  reply_markup: {
    inline_keyboard:
      request.episode_goals && request.request_id
        ? [
            [
              { text: '✅ AGGIUNTO', callback_data: `tg:${request.request_id}:all` },
              { text: '🔄 CONTROLLA PLEX', callback_data: `tg:${request.request_id}:check` },
            ],
            ...(goalsFromCell(request.episode_goals).some(
              (goal) => !goal.generic && ['active', 'paused'].includes(goal.status)
            )
              ? [
                  [
                    {
                      text: '➕ AGGIUNTI ALCUNI EPISODI',
                      callback_data: `tg:${request.request_id}:pick`,
                    },
                  ],
                ]
              : goalsFromCell(request.episode_goals).length > 1
                ? [
                    [
                      {
                        text: 'VEDI SINGOLE RICHIESTE',
                        callback_data: `tg:${request.request_id}:pick`,
                      },
                    ],
                  ]
                : []),
            [
              { text: 'IN ATTESA', callback_data: `tg:${request.request_id}:pause` },
              { text: 'DECLINA', callback_data: `tg:${request.request_id}:deny` },
            ],
          ]
        : [
            buttons.map((button) => ({
              text: button.text,
              callback_data: request.request_id
                ? `rq:${request.request_id}:${shortActions[button.action]}`
                : button.action,
            })),
          ],
  },
});
