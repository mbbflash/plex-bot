import type { RequestRecord } from '../src/domain/request';
import type { RequestStore } from '../src/infrastructure/sheet-request-store';
import { createCallbackQueryHandler } from '../src/bot/handlers/callback-query-handler';
import {
  buildApi,
  buildStore,
  LOG_CHANNEL,
  LOG_MSG_ID,
  plexWith,
  query,
  show,
  userMessage,
} from './support/present-series';

const confirmSeason = async (
  data: string,
  setup: (store: jest.Mocked<RequestStore>, api: ReturnType<typeof buildApi>) => void = () => {}
) => {
  const store = buildStore();
  const built = buildApi();
  setup(store, built);
  const handler = createCallbackQueryHandler({
    api: built.api,
    store,
    logChannel: LOG_CHANNEL,
    plex: plexWith(show('1', [1])),
  });
  await handler(query(data));
  return { store, methods: built.methods };
};

const existing: RequestRecord = {
  id: 'imdb.com/title/tt1234567',
  season: 1,
  madeby: 'bob',
  users: '8',
  timestamp: '2026-09-20T10:00:00.000Z',
  chat_id: '-100',
  msg_id: '77',
};

describe('satisfied log retraction', () => {
  it('retracts the log after creating the season request', async () => {
    const { store, methods } = await confirmSeason(`series-season:tt1234567:1:${LOG_MSG_ID}`);

    expect(store.saveRequest).toHaveBeenCalledWith(expect.objectContaining({ season: 1 }));
    expect(store.deleteSatisfiedRequest).toHaveBeenCalledWith({
      logMsgId: LOG_MSG_ID,
      chatId: LOG_CHANNEL,
      imdbId: 'tt1234567',
      userId: 7,
    });
    expect(methods.deleteMessage).toHaveBeenCalledWith(LOG_CHANNEL, LOG_MSG_ID);
    // L'esito è comunicato prima del ritiro.
    const outcomeOrder = methods.sendMessage.mock.invocationCallOrder[1];
    expect(outcomeOrder).toBeLessThan(methods.deleteMessage.mock.invocationCallOrder[0]);
  });

  it.each([
    ['joining an open request', existing],
    ['a user already waiting', { ...existing, users: '8&7' }],
  ])('retracts the log after %s', async (_label, row) => {
    const { store, methods } = await confirmSeason(
      `series-season:tt1234567:1:${LOG_MSG_ID}`,
      (mockStore) => mockStore.getRow.mockResolvedValue(row)
    );

    expect(store.deleteSatisfiedRequest).toHaveBeenCalled();
    expect(methods.deleteMessage).toHaveBeenCalledWith(LOG_CHANNEL, LOG_MSG_ID);
  });

  it('does not retract without a reference', async () => {
    const { store, methods } = await confirmSeason('series-season:tt1234567:1');

    expect(store.deleteSatisfiedRequest).not.toHaveBeenCalled();
    expect(methods.deleteMessage).not.toHaveBeenCalled();
  });

  it('does not retract on the shortcut alone', async () => {
    const { store } = await confirmSeason(`season:update:tt1234567:1:${LOG_MSG_ID}`);

    expect(store.deleteSatisfiedRequest).not.toHaveBeenCalled();
  });

  it('leaves the channel untouched when no row matches the reference', async () => {
    const { methods } = await confirmSeason(`series-season:tt1234567:1:${LOG_MSG_ID}`, (store) =>
      store.deleteSatisfiedRequest.mockResolvedValue(false)
    );

    expect(methods.deleteMessage).not.toHaveBeenCalled();
    expect(methods.editMessageText).not.toHaveBeenCalled();
  });

  it('marks the message as retracted when Telegram refuses to delete it', async () => {
    const { methods } = await confirmSeason(
      `series-season:tt1234567:1:${LOG_MSG_ID}`,
      (_store, { methods: api }) => api.deleteMessage.mockRejectedValue(new Error('too old'))
    );

    expect(methods.editMessageText).toHaveBeenCalledWith(
      LOG_CHANNEL,
      LOG_MSG_ID,
      'Creatore: @alice\nRichiede: https://www.imdb.com/it/title/tt1234567/\nStato: ↪️ Ritirata (convertita in richiesta S01)'
    );
  });

  it('keeps the user outcome when the store fails during retraction', async () => {
    const { methods } = await confirmSeason(`series-season:tt1234567:1:${LOG_MSG_ID}`, (store) =>
      store.deleteSatisfiedRequest.mockRejectedValue(new Error('sheet down'))
    );

    expect(userMessage(methods, 'La tua richiesta per S01')).toBeDefined();
    expect(methods.deleteMessage).not.toHaveBeenCalled();
  });
});
