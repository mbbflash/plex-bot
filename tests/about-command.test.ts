import type { Message } from 'grammy/types';
import { createMessageHandler } from '../src/bot/handlers/message-handler';
import { appVersion } from '../src/domain/app-version';
import { buildApi, buildStore } from './support/present-series';
import { buildMetadataSource } from '../scripts/build-metadata';

it.each(['/about', '/ABOUT@plex_bot'])(
  'reports local metadata as plain text for %s',
  async (text) => {
    const { api, methods } = buildApi();
    const handler = createMessageHandler({ api, store: buildStore(), logChannel: '-100' });
    await handler({ text, chat: { id: 10 } } as Message);
    expect(appVersion).toEqual({ version: '3.0.0', buildNumber: 0, releaseDate: '2026-12-25' });
    expect(methods.sendMessage).toHaveBeenCalledWith(
      10,
      'Matflix bot ver 3.0.0 build 0\nrilasciato il 25/12/2026'
    );
  }
);

it('injects git count and the Rome deployment day into a standalone source module', () => {
  const source = buildMetadataSource('47', new Date('2026-10-04T23:30:00Z'));
  expect(source).toContain("buildNumber: 47, releaseDate: '2026-10-05'");
  expect(() => buildMetadataSource('0', new Date())).toThrow('Invalid git commit count');
  expect(() => buildMetadataSource('47; dangerous', new Date())).toThrow();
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
    expect.stringContaining('Matflix bot ver 3.0.0')
  );
});
