import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { build } from 'esbuild';
import { bundleOptions } from '../scripts/staging-package';

/** Il pacchetto rinomina le classi: solo eseguendolo si vede se Telegram resta raggiungibile. */
it('can still call Telegram after bundling', async () => {
  const server = createServer((_request, response) => {
    response.setHeader('content-type', 'application/json');
    response.end('{"ok":true,"result":{"message_id":7}}');
  });
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', resolve);
  });
  const { port } = server.address() as AddressInfo;
  const { outputFiles } = await build({
    ...bundleOptions,
    stdin: {
      contents: `import { Bot } from 'grammy';
        // Come nel bot: il nome globale costringe il pacchetto a rinominare la classe omonima.
        export const limit = () => AbortSignal.timeout(1_000);
        export const send = (apiRoot) =>
          new Bot('1:test', { client: { apiRoot } }).api.sendMessage(1, 'Prova');`,
      resolveDir: process.cwd(),
    },
    format: 'cjs',
  });
  const loaded = { exports: {} as { send(root: string): Promise<{ message_id: number }> } };
  // oxlint-disable-next-line no-new-func -- esegue il pacchetto appena creato, come farebbe Lambda
  new Function('module', 'exports', 'require', outputFiles[0].text)(
    loaded,
    loaded.exports,
    require
  );
  try {
    await expect(loaded.exports.send(`http://127.0.0.1:${port}`)).resolves.toEqual({
      message_id: 7,
    });
  } finally {
    server.close();
  }
});
