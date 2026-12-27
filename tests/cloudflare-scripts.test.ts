import childProcess from 'node:child_process';
import {
  authorizationHeaders,
  deployedUrl,
  errorCodes,
  matchingAccount,
  signedInAccount,
  workerUrl,
  wranglerCommand,
} from '../scripts/cloudflare-cli';
import {
  cpuReport,
  createEventReader,
  isFailure,
  measureOf,
  type TailEvent,
} from '../scripts/cpu-report';

const accountId = 'a'.repeat(32);
const identity = (...ids: string[]) =>
  `warning\n${JSON.stringify({ loggedIn: true, accounts: ids.map((id) => ({ id, name: 'Prova' })) })}`;

it('deploys only to the declared Cloudflare account', () => {
  expect(matchingAccount(identity('b'.repeat(32), accountId), accountId)).toBe('Prova');
  expect(() => matchingAccount(identity('b'.repeat(32)), accountId)).toThrow('different account');
  expect(() => matchingAccount('{"loggedIn":false}', accountId)).toThrow('not signed in');
  expect(() => matchingAccount('', accountId)).toThrow('not signed in');
});

it('runs the wrangler of the lockfile', () => {
  expect(wranglerCommand(['whoami'])).toEqual([
    expect.stringMatching(/node_modules.wrangler.bin.wrangler\.js$/),
    'whoami',
  ]);
  expect(() => wranglerCommand([], '/missing')).toThrow('npm ci');
});

it('reads the credentials of wrangler without ever showing them', () => {
  expect(authorizationHeaders('notice\n{"type":"oauth","token":"abc"}')).toEqual({
    Authorization: 'Bearer abc',
  });
  expect(authorizationHeaders('{"key":"k","email":"e"}')).toEqual({
    'X-Auth-Key': 'k',
    'X-Auth-Email': 'e',
  });
  expect(() => authorizationHeaders('{"token": super-secret')).toThrow(/^(?!.*super-secret)/);
});

const missing = () => Response.json({}, { status: 404 });
const named = (subdomain: unknown) => Response.json({ result: { subdomain } });

it('asks Cloudflare for the address of the Worker', async () => {
  const spawn = jest.spyOn(childProcess, 'spawnSync').mockReturnValue({
    stdout: '{"type":"oauth","token":"abc"}',
  } as ReturnType<typeof childProcess.spawnSync>);
  const fetcher = jest.spyOn(globalThis, 'fetch');
  const answers = (own: Response, account: Response) =>
    fetcher.mockReset().mockResolvedValueOnce(own).mockResolvedValueOnce(account);

  answers(named({ url: 'https://bot.prova.workers.dev' }), missing());
  await expect(workerUrl(accountId, 'bot')).resolves.toBe('https://bot.prova.workers.dev');
  expect(fetcher).toHaveBeenCalledTimes(1);
  answers(named({ url: 'https://bot.evil.test' }), named('prova'));
  await expect(workerUrl(accountId, 'bot')).resolves.toBe('https://bot.prova.workers.dev');
  answers(missing(), named('evil.test/'));
  await expect(workerUrl(accountId, 'bot')).rejects.toThrow('workers.dev address');
  answers(missing(), Response.json({}, { status: 403 }));
  await expect(workerUrl(accountId, 'bot')).rejects.toThrow('workers.dev address');
  fetcher.mockRestore();
  spawn.mockRestore();
});

it('does not ask for the account when the token belongs to one Worker', () => {
  const spawn = jest.spyOn(childProcess, 'spawnSync');
  jest.replaceProperty(process, 'env', { ...process.env, CLOUDFLARE_API_TOKEN: 'token' });
  expect(signedInAccount(accountId)).toContain('CLOUDFLARE_API_TOKEN');
  expect(spawn).not.toHaveBeenCalled();
  jest.restoreAllMocks();
});

it('reads the public address from the deployment output', () => {
  const url = 'https://plex-bot-staging.prova.workers.dev';
  const deploy = JSON.stringify({ type: 'deploy', targets: ['schedule: */30 * * * *', url] });
  expect(deployedUrl(`{"type":"wrangler-session"}\n${deploy}\n`)).toBe(url);
  expect(() => deployedUrl('{"type":"deploy","targets":[]}\n')).toThrow('workers.dev');
});

const botEvent = (cpuTime: number, cold: boolean, outcome = 'ok'): TailEvent => ({
  cpuTime,
  outcome,
  entrypoint: 'PlexBotObject',
  logs: [
    { message: ['altro messaggio'] },
    { message: [JSON.stringify({ operation: '/start', cold })] },
  ],
});

const row = (operazione: string, ...values: number[]) => ({
  operazione,
  volte: values[0],
  'mediana ms': values[1],
  'massimo ms': values[2],
  'oltre 10 ms': values[3],
  'fermate per CPU': values[4],
  'altri errori': values[5],
});

it('summarizes the CPU of each operation from split output', () => {
  const events: TailEvent[] = [];
  const read = createEventReader((event) => events.push(event));
  const text = [
    botEvent(12, true),
    botEvent(2, false),
    botEvent(4, false),
    botEvent(3, false),
    botEvent(11, false, 'exceededCpu'),
    { cpuTime: 1, outcome: 'ok', event: {}, logs: [] },
    { cpuTime: 1, outcome: 'exception', event: { cron: '*/30 * * * *' } },
    { cpuTime: 10, outcome: 'exceededCpu', entrypoint: 'PlexBotObject', logs: [] },
  ]
    .map((event) => `${JSON.stringify(event, null, 4)}\r\n`)
    .join('');
  for (let index = 0; index < text.length; index += 7) {
    read(text.slice(index, index + 7));
  }
  expect(events).toHaveLength(8);
  expect(cpuReport(events.map(measureOf))).toEqual([
    row('/start', 4, 4, 11, 1, 1, 0),
    row('/start, a freddo', 1, 12, 12, 1, 0, 0),
    row('bot (interrotto subito)', 1, 10, 10, 0, 1, 0),
    row('ingresso (messaggi)', 1, 1, 1, 0, 0, 0),
    row('ingresso (ogni 30 minuti)', 1, 1, 1, 0, 0, 1),
  ]);
});

it('shows only the numbers of the errors of Cloudflare', () => {
  const output = 'https://bot.name.workers.dev refused [code: 10021]\n[code: 10021] [code: 7003]';
  expect(errorCodes(output)).toBe('code 10021, code 7003');
  expect(errorCodes('https://bot.name.workers.dev refused')).toBe('without a code');
});

const logged = (level: string, message: string): TailEvent => ({
  outcome: 'ok',
  logs: [{ level, message: [message] }],
});
it.each([
  [false, { outcome: 'ok', logs: [] }],
  [false, { outcome: 'canceled' }],
  [false, logged('log', '{"operation":"/start"}')],
  [false, logged('error', '{"callbackFailure":"acknowledge","code":400}')],
  [true, logged('error', '{"callbackFailure":"action","code":400}')],
  [true, logged('error', 'Error: TypeError')],
  [true, { outcome: 'exception' }],
  [true, {}],
])('counts as a failure: %s', (failure, event) => {
  expect(isFailure(event)).toBe(failure);
});
