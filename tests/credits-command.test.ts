import type { Message } from 'grammy/types';
import { creditsMessage } from '../src/bot/credits';
import { disabledPlexAvailability } from '../src/domain/plex-availability';
import { createMessageHandler } from '../src/bot/handlers/message-handler';
import { appVersion } from '../src/domain/app-version';
import { buildApi, buildStore } from './support/present-series';
import { assertRelease, buildDefines } from '../scripts/build-metadata';

it.each(['/credits', '/CREDITS@plex_bot', '/about'])(
  'reports local metadata as plain text for %s',
  async (text) => {
    const { api, methods } = buildApi();
    const handler = createMessageHandler({ api, store: buildStore(), logChannel: '-100' });
    await handler({ text, chat: { id: 10 } } as Message);
    expect(appVersion).toEqual({ version: '3.0.0', buildNumber: 0, releaseDate: '2026-12-25' });
    expect(methods.sendMessage).toHaveBeenCalledWith(
      10,
      expect.stringMatching(/^Matflix bot ver 3\.0\.0 build 0\nrilasciato il 25\/12\/2026\n\n/),
      expect.objectContaining({ link_preview_options: { is_disabled: true } })
    );
  }
);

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
  expect(about()).toBe('Matflix bot ver 3.0.0 build 47\nrilasciato il 05/10/2026');
  jest.dontMock('../src/domain/app-build');
  jest.resetModules();
});
it('shows the TMDB credit notice and configured logo in /credits', async () => {
  const { api, methods } = buildApi();
  const sendPhoto = jest.fn().mockResolvedValue(true);
  api.sendPhoto = sendPhoto;
  const handler = createMessageHandler({
    api,
    store: buildStore(),
    logChannel: '-100',
    tvAttributionLogoUrl: 'https://example.test/approved-logo.png',
  });
  await handler({ text: '/credits', chat: { id: 10 } } as Message);
  expect(sendPhoto).toHaveBeenCalledWith(10, 'https://example.test/approved-logo.png', {
    caption: expect.stringContaining(
      'This product uses the TMDB API but is not endorsed or certified by TMDB.'
    ),
    disable_notification: true,
  });
  expect(methods.sendMessage).toHaveBeenCalledWith(
    10,
    expect.stringContaining('Matflix bot ver 3.0.0'),
    expect.anything()
  );
});

const credited = async (
  options: Omit<Parameters<typeof creditsMessage>[0], 'api' | 'logChannel'> = {}
) => {
  const { api } = buildApi();
  const { text, entities } = await creditsMessage({ api, logChannel: '-100', ...options });
  return entities.map(({ offset, length }) => text.slice(offset, offset + length));
};

it('credits only the services that this configuration really uses', async () => {
  expect(await credited()).toEqual(['IMDb', 'grammY', 'Claude']);
  expect(await credited({ plex: disabledPlexAvailability })).not.toContain('Plex');
  expect(
    await credited({
      plex: { find: jest.fn() },
      tvAttributionLogoUrl: 'https://example.test/logo.png',
      onCloudflare: true,
    })
  ).toEqual(['Plex', 'IMDb', 'TMDB', 'Cloudflare', 'grammY', 'Claude']);
});

it('links every service over HTTPS and claims no endorsement', async () => {
  const { text, entities } = await creditsMessage({ api: buildApi().api, logChannel: '-100' });
  expect(entities.every((item) => 'url' in item && item.url.startsWith('https://'))).toBe(true);
  expect(text).toContain('non sponsorizzano né approvano questo bot');
});
