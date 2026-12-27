import { Recap } from '../src/bot/recap/recap';
import type { TelegramApi } from '../src/bot/types';
import { BotDatabase } from '../src/infrastructure/bot-database';
import { localDatabase } from '../src/infrastructure/local-database';
import { SqlRecap } from '../src/infrastructure/sql-recap';
import { ADMIN, PUBLIC, refusal, setup } from './support/recap-setup';

beforeEach(() => jest.spyOn(console, 'error').mockImplementation(() => {}));
afterEach(() => jest.restoreAllMocks());

it('starts from what is already there and says nothing', async () => {
  const { api, recap, read } = await setup();
  expect(api.sendMessage).not.toHaveBeenCalled();
  expect(recap.due()).toBe(false);
  await recap.run();
  expect(read).toHaveBeenCalledTimes(1);
});

it('waits for six in the evening of the first day, Italian time', async () => {
  const { recap, at } = await setup();
  at('2027-01-01T16:59:00Z');
  expect(recap.due()).toBe(false);
  at('2027-01-01T17:00:00Z');
  expect(recap.due()).toBe(true);
  at('2027-01-02T01:00:00Z');
  expect(recap.due()).toBe(true);
});

it('only previews in the admin channel and publishes after the button', async () => {
  const { recap, at, add, sent, press, store } = await setup();
  add(10);
  at('2027-01-01T17:00:00Z');
  await recap.run();
  expect(sent(PUBLIC)).toHaveLength(0);
  expect(sent(ADMIN)).toHaveLength(2);
  await press('go');
  expect(sent(PUBLIC)).toHaveLength(1);
  expect(store.draft).toBeUndefined();
  expect(recap.due()).toBe(false);
  at('2027-02-01T17:00:00Z');
  await recap.run();
  expect(sent(ADMIN)).toHaveLength(2);
});

it('waits below ten additions, but no more than three months', async () => {
  const { recap, at, add, sent } = await setup();
  add(9);
  for (const month of ['2027-01', '2027-02']) {
    at(`${month}-01T17:00:00Z`);
    await recap.run();
  }
  expect(sent(ADMIN)).toHaveLength(0);
  at('2027-03-01T17:00:00Z');
  await recap.run();
  expect(sent(ADMIN)).toHaveLength(2);
});

it('sends nothing when nothing arrived, however long it takes', async () => {
  const { recap, at, api } = await setup();
  at('2027-09-01T17:00:00Z');
  await recap.run();
  expect(api.sendMessage).not.toHaveBeenCalled();
});

it('publishes once on a double tap, and never from an old preview', async () => {
  const { command, recap, add, press, sent, store, api } = await setup();
  add(1);
  await command('/recap');
  await recap.run();
  const old = store.draft!.id;
  await press('go');
  await press('go', { id: old });
  expect(sent(PUBLIC)).toHaveLength(1);
  expect(api.answerCallbackQuery).toHaveBeenLastCalledWith(
    'q',
    expect.objectContaining({ show_alert: true })
  );
});

it('lets only administrators press, and only in the admin channel', async () => {
  const { command, recap, add, press, sent, store } = await setup();
  add(1);
  await command('/recap');
  await recap.run();
  for (const action of ['go', 'no', 'drop']) {
    await press(action, { user: 2 });
    await press(action, { chat: PUBLIC });
  }
  expect(sent(PUBLIC)).toHaveLength(0);
  expect(store.draft).toBeDefined();
});

it('accepts /recap only in the admin channel', async () => {
  const { command, schedule, recap, sent, store } = await setup();
  expect(await command('/recap', PUBLIC)).toBe(true);
  expect(schedule).not.toHaveBeenCalled();
  expect(await command('/recapito')).toBe(false);
  await command('/recap@bot_di_prova');
  expect(schedule).toHaveBeenCalledTimes(1);
  await recap.run();
  expect(sent(ADMIN).at(-1)?.[1]).toBe(
    'Su Plex non è arrivato niente di nuovo dal 10 dicembre 2026.'
  );
  expect(store.asked).toBe(false);
});

it('keeps the titles for later, or drops them for good', async () => {
  const { command, recap, add, press, store, sent } = await setup();
  add(2);
  await command('/recap');
  await recap.run();
  await press('no');
  await command('/recap');
  await recap.run();
  expect(store.draft?.total).toBe(2);
  await press('skip');
  await press('back');
  expect(store.draft).toBeDefined();
  await press('drop');
  await command('/recap');
  await recap.run();
  expect(store.draft).toBeUndefined();
  expect(sent(PUBLIC)).toHaveLength(0);
});

it('does not list or publish thousands of titles', async () => {
  const { command, recap, add, press, sent, store } = await setup();
  add(2000);
  await command('/recap');
  await recap.run();
  expect(sent(ADMIN).at(-1)?.[1]).toContain('2000 aggiunte');
  await press('go');
  expect(sent(PUBLIC)).toHaveLength(0);
  await press('drop');
  expect(store.known()?.size).toBe(2005);
});

it('resumes after an error without repeating what is already out', async () => {
  const { command, recap, add, press, sent, api, store } = await setup();
  add(100);
  await command('/recap');
  await recap.run();
  expect(store.draft!.messages.length).toBeGreaterThan(1);
  api.sendMessage.mockImplementationOnce(async () => {
    throw refusal(403);
  });
  await press('go');
  expect(store.draft?.sent).toBe(1);
  expect(api.editMessageText.mock.calls.at(-1)?.[2]).toContain('amministratore');
  await press('go');
  expect(sent(PUBLIC).filter(([, url]) => String(url).startsWith('https'))).toHaveLength(1);
  expect(store.draft).toBeUndefined();
});

it('asks a person to look when it stopped while publishing', async () => {
  const { command, recap, add, press, sent, store, api } = await setup();
  add(1);
  await command('/recap');
  await recap.run();
  store.draft = { ...store.draft!, sending: true };
  await press('go');
  expect(sent(PUBLIC)).toHaveLength(0);
  expect(api.editMessageText.mock.calls.at(-1)?.[2]).toContain('Mi sono interrotto');
  await press('go');
  expect(sent(PUBLIC)).toHaveLength(1);
});

it('never sends again by itself when Telegram delivers a failed tap twice', async () => {
  const { command, recap, add, press, sent, api } = await setup();
  add(1);
  await command('/recap');
  await recap.run();
  api.sendPhoto.mockImplementationOnce(async () => {
    throw new Error('timeout');
  });
  api.editMessageText.mockImplementationOnce(async () => {
    throw new Error('timeout');
  });
  await expect(press('go')).rejects.toThrow();
  await press('go');
  expect(sent(PUBLIC)).toHaveLength(1);
  expect(api.editMessageText.mock.calls.at(-1)?.[2]).toContain('Mi sono interrotto');
});

it('warns when the previous recap stopped halfway', async () => {
  const { command, recap, add, sent, store } = await setup();
  add(1);
  await command('/recap');
  await recap.run();
  store.draft = { ...store.draft!, sending: true };
  await command('/recap');
  await recap.run();
  expect(sent(ADMIN).at(-1)?.[1]).toContain('si è interrotta');
});

it('publishes as text when Telegram cannot fetch the cover', async () => {
  const { command, recap, add, press, api } = await setup();
  add(1);
  await command('/recap');
  await recap.run();
  api.sendPhoto.mockImplementationOnce(async () => {
    throw refusal(400);
  });
  await press('go');
  expect(api.sendMessage).toHaveBeenCalledWith(
    PUBLIC,
    expect.stringContaining('Titolo'),
    expect.anything()
  );
});

it('tries again when Plex is off, and tells who asked', async () => {
  const { recap, at, add, read, sent, command } = await setup();
  add(10);
  at('2027-01-01T17:00:00Z');
  read.mockRejectedValueOnce(new Error('offline'));
  await recap.run();
  expect(sent(ADMIN)).toHaveLength(0);
  expect(recap.due()).toBe(true);
  await command('/recap');
  read.mockRejectedValueOnce(new Error('offline'));
  await recap.run();
  expect(sent(ADMIN).at(-1)?.[1]).toContain('Non riesco a leggere Plex');
  await recap.run();
  expect(sent(ADMIN)).toHaveLength(3);
});

it('does not announce the year again after the database comes back from a backup', async () => {
  const { store, library } = await setup();
  await store.setSince(3);
  const sql = localDatabase();
  const database = new BotDatabase(sql);
  await database.table('bot_control').addRow({ key: 'recap', mode: 'on', started_at: '3' });
  const restored = new SqlRecap(sql, database);
  expect(restored.known()).toBeUndefined();
  const api = { sendMessage: jest.fn() } as unknown as TelegramApi;
  const options = { channel: PUBLIC, words: { greeting: '', closing: '' }, covers: [] };
  const recap = new Recap(
    {
      ...options,
      store: restored,
      library: async () => ({ titles: library, warnings: [] }),
      schedule: async () => {},
    },
    api,
    ADMIN
  );
  await recap.run();
  expect([...restored.known()!]).toEqual(['tt1', 'tt2', 'tt3']);
});

it('tells administrators about a library name that is wrong', async () => {
  const { command, recap, add, read, sent, library } = await setup();
  const warnings = ['Su Plex non trovo "Cartoon"'];
  read.mockResolvedValue({ titles: library, warnings });
  await command('/recap');
  await recap.run();
  expect(sent(ADMIN).at(-1)?.[1]).toMatch(/niente di nuovo.*\n\n⚠️ Su Plex non trovo "Cartoon"$/s);
  add(1);
  await command('/recap');
  await recap.run();
  expect(sent(ADMIN).at(-1)?.[1]).toContain('⚠️ Su Plex non trovo "Cartoon"');
  expect(sent(PUBLIC)).toHaveLength(0);
});
