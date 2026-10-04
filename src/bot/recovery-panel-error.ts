const reasons: Array<[RegExp, string]> = [
  [/invalid recovery panel reference/i, 'INVALID_REFERENCE'],
  [/missing or ambiguous recovery panel/i, 'AMBIGUOUS_REFERENCE'],
  [/prepare bot_panels/i, 'MISSING_STORAGE'],
  [/another chat/i, 'CHAT_MISMATCH'],
  [/chat not found/i, 'CHAT_NOT_FOUND'],
  [
    /not enough rights|not have rights|chat_write_forbidden|not an administrator/i,
    'PERMISSION_DENIED',
  ],
  [/bot was blocked|bot is not a member|bot was kicked/i, 'BOT_UNAVAILABLE'],
  [/message to edit not found|message_id_invalid/i, 'MESSAGE_MISSING'],
  [/invalid token|unauthorized|empty token/i, 'TOKEN_FAILURE'],
  [/forbidden/i, 'FORBIDDEN'],
  [/too many requests/i, 'RATE_LIMIT'],
  [/cannot read properties of undefined/i, 'INVALID_RESPONSE'],
  [/fetch failed|network|socket|etimedout/i, 'NETWORK_FAILURE'],
];

/** Safe progress diagnostics: never retain or print raw API errors or credentials. */
export class RecoveryPanelFailure extends Error {
  constructor(stage: string, error: unknown) {
    const data = error as {
      description?: unknown;
      message?: unknown;
      error_code?: unknown;
      response?: { status?: unknown };
    } | null;
    const description = String(data?.description ?? data?.message ?? '');
    const reason = reasons.find(([pattern]) => pattern.test(description))?.[1] ?? 'UNKNOWN';
    const status = Number(data?.error_code ?? data?.response?.status);
    const code = Number.isInteger(status) && status >= 100 && status <= 599 ? status : 'unknown';
    super(`Recovery panel ${stage} failed: ${reason} (status ${code})`);
    this.name = 'RecoveryPanelFailure';
  }
}
