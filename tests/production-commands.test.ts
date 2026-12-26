import type { SavedTables } from '../src/cloudflare/maintenance';
import { tableNames } from '../src/infrastructure/stored-tables';

const own = 'https://plex-bot-production.account.workers.dev';
const old = 'https://old.test/bot';

// Un bot, un Worker e Telegram finti: conta l'ordine con cui i comandi li cambiano.
const world = {
  webhook: old,
  secrets: new Map<string, string>(),
  steps: [] as string[],
  tables: {} as SavedTables,
  source: {} as SavedTables,
  previous: undefined as unknown,
};

const api = {
  getMe: async () => ({ id: 7, username: 'example_bot' }),
  getWebhookInfo: async () => ({ url: world.webhook, has_custom_certificate: false }),
  getChatMember: async () => ({ status: 'administrator', can_post_messages: true }),
  getChat: async () => ({ type: 'channel' }),
  setWebhook: async (url: string) => {
    world.steps.push(`webhook ${url === own ? 'own' : 'old'}`);
    world.webhook = url;
    return true;
  },
};

jest.mock('grammy', () => ({
  ...jest.requireActual('grammy'),
  Bot: jest.fn(() => ({ api })),
}));
jest.mock('../src/bot/commands', () => ({ registerTelegramCommands: jest.fn() }));
jest.mock('../src/infrastructure/google-document', () => ({ createDocument: jest.fn() }));
jest.mock('../scripts/database-source', () => ({
  ...jest.requireActual('../scripts/database-source'),
  readSpreadsheet: async () => world.source,
}));
jest.mock('../scripts/build-metadata', () => ({
  git: () => '',
  currentBuild: () => [],
  assertRelease: jest.fn(),
}));
jest.mock('../scripts/deploy-services', () => ({
  checkGoogle: jest.fn(),
  checkTmdb: jest.fn(),
  checkUsage: jest.fn(),
  checkWatchdog: jest.fn(),
}));
jest.mock('../scripts/deploy-config', () => ({
  ...jest.requireActual('../scripts/deploy-config'),
  readConfig: () => ({
    accountId: 'a',
    token: '7:test',
    logChannel: '-100',
    webhookSecret: 'w'.repeat(40),
    google: '{}',
    importSpreadsheet: 'source',
    previousWebhookSecret: '',
  }),
  workerSecrets: () => ({ TELEGRAM_WEBHOOK_SECRET: 'w'.repeat(40) }),
}));
jest.mock('../scripts/webhook-switch', () => ({
  ...jest.requireActual('../scripts/webhook-switch'),
  savePrevious: (value: unknown) => {
    world.previous = value;
  },
  readPrevious: () => world.previous,
}));
jest.mock('../scripts/cloudflare-cli', () => ({
  signedInAccount: () => 'a',
  workerUrl: async () => own,
  deployedUrl: () => own,
  deployWorker: (_: string, __: string, { secretsFile }: { secretsFile: string }) => {
    const { readFileSync } = jest.requireActual<typeof import('node:fs')>('node:fs');
    // Come wrangler: i segreti assenti dal file restano quelli di prima.
    for (const [name, value] of Object.entries(JSON.parse(readFileSync(secretsFile, 'utf8')))) {
      world.secrets.set(name, value as string);
    }
    const { writeFileSync } = jest.requireActual<typeof import('node:fs')>('node:fs');
    writeFileSync(secretsFile.replace('secrets.json', 'output.ndjson'), '');
  },
  setWorkerSecret: (_: string, __: string, name: string, value: string) => {
    if (name !== 'MAINTENANCE_SECRET') {
      world.steps.push(`put ${name}`);
    }
    world.secrets.set(name, value);
  },
  deleteWorkerSecret: (_: string, __: string, name: string) => {
    if (name !== 'MAINTENANCE_SECRET') {
      world.steps.push(`delete ${name}`);
    }
    world.secrets.delete(name);
  },
}));

const answer = async (url: string | URL, init?: RequestInit) => {
  const given = new Headers(init?.headers).get('x-telegram-bot-api-secret-token');
  const maintenance = new URL(url).pathname === '/maintenance';
  if (given !== world.secrets.get(maintenance ? 'MAINTENANCE_SECRET' : 'TELEGRAM_WEBHOOK_SECRET')) {
    return new Response('{}', { status: 401 });
  }
  const asleep = world.secrets.has('BOT_STANDBY');
  if (!maintenance) {
    return new Response('{}', { status: asleep ? 503 : 200 });
  }
  return Response.json({ ok: true, jurisdiction: 'eu', asleep, rows: {}, tables: world.tables });
};

const printed: string[] = [];
const run = async (script: 'switch-production' | 'deploy-cloudflare', ...flags: string[]) => {
  world.steps = [];
  printed.length = 0;
  process.argv = ['node', script, ...flags];
  let finished = false;
  const done = (line: unknown) => printed.push(String(line));
  jest.spyOn(console, 'log').mockImplementation(done);
  jest.spyOn(console, 'error').mockImplementation(done);
  await jest.isolateModulesAsync(async () => {
    await import(`../scripts/${script}`);
  });
  while (!finished) {
    const before = printed.length;
    // I comandi non restituiscono nulla: sono finiti quando non scrivono più.
    // oxlint-disable-next-line no-await-in-loop
    await new Promise((resolve) => setTimeout(resolve, 40));
    finished = printed.length === before;
  }
  return printed.join('\n');
};

const tables = (...ids: string[]) =>
  ({
    ...Object.fromEntries(tableNames.map((name) => [name, []])),
    requests: ids.map((request_id) => ({ request_id })),
  }) as unknown as SavedTables;

beforeEach(() => {
  jest.spyOn(globalThis, 'fetch').mockImplementation(answer as typeof fetch);
  world.webhook = old;
  world.previous = undefined;
  world.tables = tables('a');
  world.source = tables('a');
  world.secrets = new Map([
    ['TELEGRAM_WEBHOOK_SECRET', 'first'],
    ['BOT_STANDBY', 'true'],
  ]);
});

const { argv } = process;
afterEach(() => {
  process.argv = argv;
  process.exitCode = undefined;
  jest.restoreAllMocks();
});

it('publishes asleep while another server owns Telegram', async () => {
  world.secrets = new Map();
  await expect(run('deploy-cloudflare', '--production')).resolves.toContain('asleep');
  expect(world.secrets.get('CREDITS_IMAGE_URL')).toMatch(`${own}/`);
  expect(world.secrets.get('BOT_STANDBY')).toBe('true');
  expect(world.webhook).toBe(old);
  expect(world.steps).toEqual([]);
});

it('updates a production bot already in use without putting it to sleep', async () => {
  world.secrets.delete('BOT_STANDBY');
  world.webhook = own;
  await run('deploy-cloudflare', '--production');
  expect(world.secrets.has('BOT_STANDBY')).toBe(false);
  expect(world.steps).toEqual(['webhook own']);
});

it('only checks without an explicit request', async () => {
  await expect(run('switch-production')).resolves.toContain('nothing was moved');
  expect(world.steps).toEqual([]);
  world.source = tables('a', 'b');
  await expect(run('switch-production', '--now')).resolves.toContain('import again');
  expect(world.steps).toEqual([]);
});

it('moves Telegram before waking the bot, and goes back after putting it to sleep', async () => {
  await run('switch-production', '--now');
  const sleep = ['put BOT_STANDBY', 'put TELEGRAM_WEBHOOK_SECRET'];
  expect(world.steps).toEqual([...sleep, 'webhook own', 'delete BOT_STANDBY']);
  expect(world.previous).toMatchObject({ url: old });
  await expect(run('switch-production', '--now')).resolves.toContain('Nothing to do');
  expect(world.steps).toEqual([]);
  await run('switch-production', '--back');
  expect(world.steps).toEqual([...sleep, 'webhook old']);
  expect(world.secrets.has('BOT_STANDBY')).toBe(true);
});

it('finishes a switch interrupted before waking the bot', async () => {
  await run('switch-production', '--now');
  world.secrets.set('BOT_STANDBY', 'true');
  world.source = tables('changed');
  await run('switch-production', '--now');
  expect(world.secrets.has('BOT_STANDBY')).toBe(false);
  expect(world.previous).toMatchObject({ url: old });
});
