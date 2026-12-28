import { spawn } from 'node:child_process';
import { checkProduction } from '../scripts/check-production';
import { summarize } from '../scripts/job-summary';
import { watchLogs } from '../scripts/log-watch';

const own = 'https://plex-bot-production.account.workers.dev';
let script = '';
jest.mock('../scripts/cloudflare-cli', () => ({
  tailWorker: () =>
    spawn(process.execPath, ['-e', script], { stdio: ['ignore', 'pipe', 'ignore'] }),
  workerUrl: async () => own,
}));
const mockWebhook = jest.fn();
jest.mock('grammy', () => ({
  ...jest.requireActual('grammy'),
  Bot: jest.fn(() => ({ api: { getWebhookInfo: mockWebhook } })),
}));
jest.mock('../scripts/job-summary', () => ({ summarize: jest.fn() }));

const print = (...events: object[]) =>
  events.map((event) => `console.log(${JSON.stringify(JSON.stringify(event, null, 2))});`).join('');
const open = 'setInterval(() => {}, 1000);';
const count = async (source: string) => {
  script = source;
  return (await watchLogs('account', 'bot', 500))();
};

it('counts the executions with an error', async () => {
  const error = { outcome: 'ok', logs: [{ level: 'error', message: ['Error: TypeError'] }] };
  const sent = { outcome: 'ok', logs: [{ message: ['{"delivery":"Delivered"}'] }] };
  const source = print(sent, error, { outcome: 'exception' }) + open;
  await expect(count(source)).resolves.toEqual({
    executions: 3,
    errors: 2,
    delivered: 1,
    complete: true,
  });
});

it.each([
  ['stop early', print({ outcome: 'ok' }), 'lettura interrotta'],
  ['are empty', open, 'nessun evento'],
  [
    'cannot be read',
    `${print({ outcome: 'ok' })}console.log('{ private\\n}\\n');${open}`,
    'un evento illeggibile',
  ],
])('does not trust logs that %s', async (_, source, gap) => {
  await expect(count(source)).resolves.toMatchObject({ complete: false, gap });
});

const values = { CLOUDFLARE_ACCOUNT_ID: 'account', TELEGRAM_BOT_TOKEN: '7:test' };
it.each([
  ['is fine', { url: own, last_error_date: 1 }, '✅ Bot vero a posto'],
  ['is not connected', { url: 'https://other.test' }, 'Telegram non è collegato'],
  ['refuses messages', { url: own, last_error_date: 9e9 }, 'non è riuscito a consegnare'],
])('says when production %s', async (_, webhook, text) => {
  script = print({ outcome: 'ok' }) + open;
  mockWebhook.mockResolvedValue(webhook);
  const outcome = checkProduction(values as unknown as NodeJS.ProcessEnv, 0, 500);
  await (text.startsWith('✅')
    ? expect(outcome).resolves.toBeUndefined()
    : expect(outcome).rejects.toThrow('needs a look'));
  const summary = jest.mocked(summarize).mock.lastCall?.[0].join('\n');
  expect(summary).toContain(text);
  expect(summary).not.toContain('workers.dev');
});
