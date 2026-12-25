import type { BotDatabase } from './bot-database';
import { parseSeasonContext, SeasonContext } from '../domain/season-intent';
import { validateCell } from '../domain/request-actions';
import { makeRoomForContexts } from './context-retention';

export const saveSeasonContexts = async (
  database: BotDatabase,
  contexts: SeasonContext[]
): Promise<void> => {
  if (!contexts.length) {
    return;
  }
  const records = contexts.map((context) => ({
    token: context.token,
    chat_id: String(context.chatId),
    expires_at: new Date(context.expiresAt).toISOString(),
    payload: validateCell(JSON.stringify(parseSeasonContext(JSON.stringify(context)))),
  }));
  const table = database.table('season_contexts');
  const chat = records[0].chat_id;
  const rows = await table.getRows();
  await makeRoomForContexts(
    rows.filter((row) => String(row.get('chat_id')) === chat),
    records.length
  );
  await table.addRows(records);
};

export const getSeasonContext = async (
  database: BotDatabase,
  token: string
): Promise<SeasonContext | undefined> => {
  const rows = await database.table('season_contexts').getRows();
  const row = rows.find((item) => item.get('token') === token);
  if (!row) {
    return undefined;
  }
  const context = parseSeasonContext(String(row.get('payload')));
  if (
    context.token !== token ||
    String(context.chatId) !== String(row.get('chat_id')) ||
    new Date(context.expiresAt).toISOString() !== row.get('expires_at')
  ) {
    throw new Error('Inconsistent season context');
  }
  return context;
};
