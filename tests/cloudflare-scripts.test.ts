import { deployedUrl, matchingAccount, wranglerCommand } from '../scripts/cloudflare-cli';
import { cpuReport, createEventReader, measureOf, type TailEvent } from '../scripts/cpu-report';

const accountId = 'a'.repeat(32);
const identity = (...ids: string[]) =>
  `warning\n${JSON.stringify({ loggedIn: true, accounts: ids.map((id) => ({ id, name: 'Prova' })) })}`;

it('deploys only to the declared Cloudflare account', () => {
  expect(matchingAccount(identity('b'.repeat(32), accountId), accountId)).toBe('Prova');
  expect(() => matchingAccount(identity('b'.repeat(32)), accountId)).toThrow('different account');
  expect(() => matchingAccount('{"loggedIn":false}', accountId)).toThrow('not signed in');
  expect(() => matchingAccount('', accountId)).toThrow('not signed in');
});

it('runs the pinned wrangler through npm', () => {
  expect(wranglerCommand(['whoami'], '/npm-cli.js')).toEqual([
    '/npm-cli.js',
    'exec',
    '--yes',
    '--',
    expect.stringMatching(/^wrangler@\d+\.\d+\.\d+$/),
    'whoami',
  ]);
  expect(() => wranglerCommand([], '')).toThrow('npm run');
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
