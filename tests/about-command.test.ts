import type { Message } from 'grammy/types';
import { createMessageHandler } from '../src/bot/handlers/message-handler';
import { appVersion } from '../src/domain/app-version';
import { buildApi, buildStore } from './support/present-series';
import { buildMetadataSource } from '../scripts/build-metadata';
import { checkVersionPolicy } from '../scripts/version-policy';

it.each(['/about', '/ABOUT@plex_bot'])(
  'reports local metadata as plain text for %s',
  async (text) => {
    const { api, methods } = buildApi();
    const handler = createMessageHandler({ api, store: buildStore(), logChannel: '-100' });
    await handler({ text, chat: { id: 10 } } as Message);
    expect(appVersion).toEqual({ version: '2.12', buildNumber: 0, releaseDate: '2026-12-25' });
    expect(methods.sendMessage).toHaveBeenCalledWith(
      10,
      'Matflix bot ver 2.12 build 0\nrilasciato il 25/12/2026'
    );
  }
);

it('injects git count and the Rome deployment day into a standalone source module', () => {
  const source = buildMetadataSource('47', new Date('2026-10-04T23:30:00Z'));
  expect(source).toContain("buildNumber: 47, releaseDate: '2026-10-05'");
  expect(() => buildMetadataSource('0', new Date())).toThrow('Invalid git commit count');
  expect(() => buildMetadataSource('47; dangerous', new Date())).toThrow();
});

const versionSource = (version: string, date = '2026-10-04') =>
  `export const version = '${version}';\nexport const fallbackReleaseDate = '${date}';`;

it.each(['feat: add feature', 'feat(bot): add feature', 'feat!: replace feature'])(
  'requires an actual bump for %s',
  (subject) => {
    expect(() =>
      checkVersionPolicy([subject], versionSource('2.1'), versionSource('2.1'))
    ).toThrow();
    expect(() =>
      checkVersionPolicy([subject], versionSource('2.1'), versionSource('2.2'))
    ).not.toThrow();
  }
);

it('checks all subjects and permits initial metadata or a major bump', () => {
  expect(() =>
    checkVersionPolicy(['fix: repair', 'feat: new'], versionSource('2.1'), versionSource('2.1'))
  ).toThrow();
  expect(() => checkVersionPolicy(['feat: new'], undefined, versionSource('2.1'))).not.toThrow();
  expect(() =>
    checkVersionPolicy(['feat!: new'], versionSource('2.1'), versionSource('3.0'))
  ).not.toThrow();
  expect(() =>
    checkVersionPolicy(['feat: new'], versionSource('2.1'), versionSource('2.2', '2026-02-30'))
  ).toThrow();
  expect(() =>
    checkVersionPolicy(['fix: repair', 'chore: dependencies'], undefined, '')
  ).not.toThrow();
});

it('makes consumers use the generated production values', () => {
  jest.resetModules();
  jest.doMock('../src/domain/app-build', () => ({
    appBuild: { buildNumber: 47, releaseDate: '2026-10-05' },
  }));
  const { about } =
    jest.requireActual<typeof import('../src/bot/templates')>('../src/bot/templates');
  expect(about()).toBe('Matflix bot ver 2.12 build 47\nrilasciato il 05/10/2026');
  jest.dontMock('../src/domain/app-build');
  jest.resetModules();
});
it('shows the TMDB credit notice and configured logo in /about', async () => {
  const { api, methods } = buildApi();
  const sendPhoto = jest.fn().mockResolvedValue(true);
  api.sendPhoto = sendPhoto;
  const handler = createMessageHandler({
    api,
    store: buildStore(),
    logChannel: '-100',
    tvAttributionLogoUrl: 'https://example.test/approved-logo.png',
  });
  await handler({ text: '/about', chat: { id: 10 } } as Message);
  expect(sendPhoto).toHaveBeenCalledWith(10, 'https://example.test/approved-logo.png', {
    caption: expect.stringContaining(
      'This product uses the TMDB API but is not endorsed or certified by TMDB.'
    ),
  });
  expect(methods.sendMessage).toHaveBeenCalledWith(
    10,
    expect.stringContaining('Matflix bot ver 2.12')
  );
});
