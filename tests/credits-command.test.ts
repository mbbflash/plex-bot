import { GrammyError } from 'grammy';
import type { Message } from 'grammy/types';
import { setContacts } from '../src/bot/contact';
import { creditsMessage } from '../src/bot/credits';
import { disabledPlexAvailability } from '../src/domain/plex-availability';
import { createMessageHandler } from '../src/bot/handlers/message-handler';
import { appVersion } from '../src/domain/app-version';
import { buildApi, buildStore } from './support/present-series';
import { assertRelease, buildDefines } from '../scripts/build-metadata';

const credits = (text = '/credits') => ({ text, chat: { id: 10 } }) as Message;

it.each(['/credits', '/CREDITS@plex_bot', '/about'])('answers %s as plain text', async (text) => {
  const { api, methods } = buildApi();
  const handler = createMessageHandler({ api, store: buildStore(), logChannel: '-100' });
  await handler(credits(text));
  expect(methods.sendMessage).toHaveBeenCalledWith(
    10,
    'Il bot usa IMDb, grammY e Claude Code.',
    expect.objectContaining({ link_preview_options: { is_disabled: true } })
  );
});

it('shows version, build and date only to administrators', async () => {
  const deps = { api: buildApi().api, logChannel: '-100' };
  expect(appVersion).toEqual({ version: '3.0.2', buildNumber: 0, releaseDate: '2026-12-27' });
  expect((await creditsMessage(deps, true)).text).toMatch(
    /\n\nMatflix bot ver 3\.0\.2 build 0\nrilasciato il 27\/12\/2026$/
  );
  expect((await creditsMessage(deps)).text).not.toContain('ver 3.0.2');
});

it('injects git count and the Rome deployment day into a standalone source module', () => {
  expect(buildDefines('47', new Date('2026-10-04T23:30:00Z'))).toEqual([
    '--define',
    'BOT_BUILD_NUMBER:47',
    '--define',
    'BOT_RELEASE_DATE:"2026-10-05"',
  ]);
  expect(() => buildDefines('0', new Date())).toThrow('number of commits');
  expect(() => buildDefines('47; dangerous', new Date())).toThrow();
});

it('publishes production only from a dated and committed version', () => {
  const source =
    "export const version = '3.0.0';\nexport const fallbackReleaseDate = '2026-12-25';";
  const files = (date: string) => ({ source, changelog: `## [3.0.0] - ${date}` });
  expect(() => assertRelease('', files('2026-12-25'))).not.toThrow();
  expect(() => assertRelease(' M src/local.ts', files('2026-12-25'))).toThrow('must be clean');
  expect(() => assertRelease('', files('non rilasciata'))).toThrow('not released yet');
  expect(() => assertRelease('', files('2026-12-24'))).toThrow('Release date must match');
});

it('makes consumers use the generated production values', () => {
  jest.resetModules();
  jest.doMock('../src/domain/app-build', () => ({
    appBuild: { buildNumber: 47, releaseDate: '2026-10-05' },
  }));
  const { about } =
    jest.requireActual<typeof import('../src/bot/templates')>('../src/bot/templates');
  expect(about()).toBe('Matflix bot ver 3.0.2 build 47\nrilasciato il 05/10/2026');
  jest.dontMock('../src/domain/app-build');
  jest.resetModules();
});

const NOTICE =
  'This product uses TMDB and the TMDB APIs but is not endorsed, certified, or otherwise approved by TMDB.';
const LOGO = 'https://example.test/approved-logo.png';
const images = { plain: 'https://example.test/a.png', withTmdb: 'https://example.test/b.png' };
const sending = (options: Partial<Parameters<typeof createMessageHandler>[0]>) => {
  const { api, methods } = buildApi();
  const sendPhoto = jest.fn().mockResolvedValue(true);
  api.sendPhoto = sendPhoto;
  const handler = createMessageHandler({
    api,
    store: buildStore(),
    logChannel: '-100',
    ...options,
  });
  return { sendPhoto, sendMessage: methods.sendMessage, send: () => handler(credits()) };
};

it('sends the TMDB logo apart when there is no image', async () => {
  const { send, sendPhoto, sendMessage } = sending({ tvAttributionLogoUrl: LOGO });
  await send();
  expect(sendMessage).toHaveBeenCalledWith(10, expect.stringContaining(NOTICE), expect.anything());
  expect(sendPhoto.mock.calls).toEqual([[10, LOGO, { disable_notification: true }]]);
});

it('sends one image, with TMDB only while it is in use', async () => {
  const on = sending({ tvAttributionLogoUrl: LOGO, creditsImages: images });
  await on.send();
  expect(on.sendPhoto).toHaveBeenCalledTimes(1);
  expect(on.sendPhoto).toHaveBeenCalledWith(
    10,
    images.withTmdb,
    expect.objectContaining({ caption: expect.stringContaining(NOTICE) })
  );
  expect(on.sendMessage).not.toHaveBeenCalled();
  const off = sending({ creditsImages: images });
  await off.send();
  expect(off.sendPhoto.mock.calls[0][1]).toBe(images.plain);
  expect(off.sendPhoto.mock.calls[0][2].caption).not.toContain('TMDB');
});

const failure = (error_code: number) =>
  new GrammyError('x', { ok: false, error_code, description: 'x' }, 'sendPhoto', {});

it('falls back to text when Telegram cannot fetch the image, not on other errors', async () => {
  const { send, sendPhoto, sendMessage } = sending({ creditsImages: images });
  sendPhoto.mockRejectedValueOnce(failure(400));
  await send();
  expect(sendMessage).toHaveBeenCalledTimes(1);
  sendPhoto.mockRejectedValueOnce(failure(403));
  await expect(send()).rejects.toThrow();
  expect(sendMessage).toHaveBeenCalledTimes(1);
});

it('fits in a photo caption with the longest contacts', async () => {
  const url = `https://example.test/${'a'.repeat(59)}`;
  setContacts({ owner: url, second: { name: 'A'.repeat(30), url } });
  const { text } = await creditsMessage(
    {
      api: buildApi().api,
      logChannel: '-100',
      plex: { find: jest.fn() },
      tvAttributionLogoUrl: LOGO,
      onCloudflare: true,
    },
    true
  );
  setContacts({});
  expect(text.length).toBeLessThan(1024);
});

const credited = async (
  options: Omit<Parameters<typeof creditsMessage>[0], 'api' | 'logChannel'> = {}
) => {
  const { api } = buildApi();
  const { text, entities } = await creditsMessage({ api, logChannel: '-100', ...options });
  return entities.map(({ offset, length }) => text.slice(offset, offset + length));
};

it('credits only the services that this configuration really uses', async () => {
  expect(await credited()).toEqual(['IMDb', 'grammY', 'Claude Code']);
  expect(await credited({ plex: disabledPlexAvailability })).not.toContain('Plex');
  expect(
    await credited({
      plex: { find: jest.fn() },
      tvAttributionLogoUrl: 'https://example.test/logo.png',
      onCloudflare: true,
    })
  ).toEqual(['Plex', 'IMDb', 'grammY', 'Cloudflare', 'Claude Code', 'TMDB']);
});

it('links every service over HTTPS', async () => {
  const { entities } = await creditsMessage({ api: buildApi().api, logChannel: '-100' });
  expect(entities.every((item) => 'url' in item && item.url.startsWith('https://'))).toBe(true);
});

const authorsLine = async () => {
  const { text, entities } = await creditsMessage({ api: buildApi().api, logChannel: '-100' });
  return {
    line: text.split('\n').find((line) => line.startsWith('Realizzato da')),
    links: entities.map((item) => [
      text.slice(item.offset, item.offset + item.length),
      'url' in item && item.url,
    ]),
  };
};

describe('authors', () => {
  afterEach(() => setContacts({}));

  it('links the Telegram profiles found in the configuration', async () => {
    setContacts({
      owner: 'https://t.me/primo_esempio',
      second: { name: 'Anna', url: 'https://t.me/secondo_esempio' },
    });
    const { line, links } = await authorsLine();
    expect(line).toBe(
      'Realizzato da @secondo_esempio e @primo_esempio, mantenuto da @primo_esempio.'
    );
    expect(links.slice(0, 4)).toEqual([
      ['@secondo_esempio', 'https://t.me/secondo_esempio'],
      ['@primo_esempio', 'https://t.me/primo_esempio'],
      ['@primo_esempio', 'https://t.me/primo_esempio'],
      ['IMDb', 'https://www.imdb.com'],
    ]);
  });

  it('uses the name for other pages and leaves out who is not configured', async () => {
    setContacts({ owner: 'https://example.test/contatti' });
    expect((await authorsLine()).line).toBe('Realizzato da Matteo.');
    setContacts({});
    expect((await authorsLine()).line).toBeUndefined();
  });
});
