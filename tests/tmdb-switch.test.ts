import { prepareRecoveryControl } from '../src/infrastructure/sql-recovery-control';
import { SqlTmdbSwitch } from '../src/infrastructure/sql-tmdb-switch';
import { accessBot, ADMIN } from './support/access-bot';
import { accessUser } from './support/user-access';
import { memoryDatabase } from './support/memory-database';

const LOGO = 'https://example.test/logo.png';
const PERSON = 42;
const setup = (creditsImages?: { plain?: string; withTmdb?: string }) => {
  const users = [accessUser(String(PERSON))];
  const { database, rows } = memoryDatabase();
  const tmdb = new SqlTmdbSwitch(database);
  return {
    database,
    rows,
    tmdb,
    ...accessBot({ users, tmdb, tvAttributionLogoUrl: LOGO, creditsImages }),
  };
};
const labels = (payload?: Record<string, unknown>) =>
  (payload?.reply_markup as { inline_keyboard: { text: string }[][] } | undefined)?.inline_keyboard
    .flat()
    .map(({ text }) => text);

it('starts on, stores the choice and keeps the recovery row', async () => {
  const { database, rows, tmdb } = setup();
  await prepareRecoveryControl(database);
  expect(await tmdb.enabled()).toBe(true);
  await tmdb.set(false);
  await tmdb.set(false);
  expect(await new SqlTmdbSwitch(database).enabled()).toBe(false);
  await prepareRecoveryControl(database);
  expect(rows('bot_control')).toHaveLength(2);
  await tmdb.set(true);
  expect(await new SqlTmdbSwitch(database).enabled()).toBe(true);
  expect(rows('bot_control')).toHaveLength(2);
});

it('shows the state under the credits and changes it with one tap', async () => {
  const chat = setup();
  await chat.write(ADMIN, '/credits');
  expect(chat.last('sendMessage')?.text).toContain('più TMDB');
  expect(labels(chat.last('sendMessage'))).toEqual(['Disattiva TMDB']);
  await chat.press(ADMIN, 'tm:off');
  await chat.press(ADMIN, 'tm:off');
  expect(await chat.tmdb.enabled()).toBe(false);
  expect(chat.last('editMessageText')?.text).not.toContain('TMDB');
  expect(labels(chat.last('editMessageText'))).toEqual(['Attiva TMDB']);
  await chat.press(ADMIN, 'tm:on');
  await chat.press(ADMIN, 'tm:on');
  expect(await chat.tmdb.enabled()).toBe(true);
  expect(chat.last('editMessageText')?.text).toContain('più TMDB');
  // Un logo con /credits e uno alla riaccensione; il tocco ripetuto non ne aggiunge altri.
  expect(chat.calls.filter(({ method }) => method === 'sendPhoto')).toHaveLength(2);
});

it('shows the credits to everyone and the switch only to administrators', async () => {
  const chat = setup();
  await chat.write(PERSON, '/credits');
  expect(chat.last('sendMessage')?.text).toContain('più TMDB');
  expect(chat.last('sendMessage')?.text).not.toContain('Matflix bot ver');
  expect(labels(chat.last('sendMessage'))).toBeUndefined();
  await chat.press(PERSON, 'tm:off');
  expect(await chat.tmdb.enabled()).toBe(true);
  expect(chat.last('editMessageText')).toBeUndefined();
});

it('offers no switch when TMDB is not configured', async () => {
  const chat = accessBot();
  await chat.write(ADMIN, '/credits');
  expect(chat.last('sendMessage')?.text).not.toContain('TMDB');
  expect(labels(chat.last('sendMessage'))).toBeUndefined();
});

it('credits TMDB only while it is on', async () => {
  const chat = setup();
  await chat.tmdb.set(false);
  await chat.write(ADMIN, '/credits');
  expect(chat.last('sendMessage')?.text).not.toContain('più TMDB');
  expect(chat.last('sendPhoto')).toBeUndefined();
  await chat.tmdb.set(true);
  await chat.write(ADMIN, '/credits');
  expect(chat.last('sendMessage')?.text).toContain('più TMDB');
  expect(chat.last('sendPhoto')?.photo).toBe(LOGO);
});

const pressUnderPhoto = ({ bot }: ReturnType<typeof setup>, data: string) => {
  const chat = { id: ADMIN, type: 'private' as const, first_name: 'Nome' };
  return bot.handleUpdate({
    update_id: 1_000,
    callback_query: {
      id: 'q',
      from: { id: ADMIN, is_bot: false, first_name: 'Nome' },
      chat_instance: 'x',
      data,
      message: { message_id: 5, date: 1, chat, photo: [] },
    },
  } as Parameters<typeof bot.handleUpdate>[0]);
};

it('replaces image and caption of the same message', async () => {
  const images = { plain: 'https://example.test/a.png', withTmdb: 'https://example.test/b.png' };
  const chat = setup(images);
  await chat.write(ADMIN, '/credits');
  expect(chat.last('sendPhoto')?.photo).toBe(images.withTmdb);
  expect(labels(chat.last('sendPhoto'))).toEqual(['Disattiva TMDB']);
  await pressUnderPhoto(chat, 'tm:off');
  expect(chat.last('editMessageMedia')?.media).toMatchObject({ media: images.plain });
  expect(labels(chat.last('editMessageMedia'))).toEqual(['Attiva TMDB']);
  await pressUnderPhoto(chat, 'tm:on');
  expect(chat.last('editMessageMedia')?.media).toMatchObject({
    media: images.withTmdb,
    caption: expect.stringContaining('approved by TMDB'),
  });
  // Il logo è già nell'immagine: non ne parte un altro.
  expect(chat.calls.filter(({ method }) => method === 'sendPhoto')).toHaveLength(1);
});

it('edits only the caption when the new state has no image', async () => {
  const chat = setup({ plain: 'https://example.test/a.png' });
  await chat.tmdb.set(false);
  await pressUnderPhoto(chat, 'tm:on');
  expect(chat.last('editMessageCaption')?.caption).toContain('più TMDB');
  expect(chat.last('sendPhoto')?.photo).toBe(LOGO);
});
