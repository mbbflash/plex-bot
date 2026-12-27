const own = 'https://plex-bot-production.account.workers.dev';
const old = 'https://old.test/bot';

// Un bot, un Worker e Telegram finti: conta l'ordine con cui i comandi li cambiano.
const world = {
  webhook: old,
  secrets: new Map<string, string>(),
  steps: [] as string[],
  jurisdiction: 'eu',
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

jest.mock('node:timers/promises', () => ({ setTimeout: async () => {} }));
jest.mock('grammy', () => ({
  ...jest.requireActual('grammy'),
  Bot: jest.fn(() => ({ api })),
}));
const mockMenus = jest.fn(async () => {});
jest.mock('../src/bot/commands', () => ({
  registerTelegramCommands: jest.fn(),
  registerAdminCommands: () => mockMenus(),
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
  }),
  workerSecrets: () => ({ TELEGRAM_WEBHOOK_SECRET: 'w'.repeat(40) }),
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
  return Response.json({ ok: true, jurisdiction: world.jurisdiction, asleep, rows: {} });
};

const printed: string[] = [];
const run = async (script: 'switch-production' | 'deploy-cloudflare', ...flags: string[]) => {
  world.steps = [];
  printed.length = 0;
  process.argv = ['node', script, ...flags];
  const done = (line: unknown) => printed.push(String(line));
  jest.spyOn(console, 'log').mockImplementation(done);
  jest.spyOn(console, 'warn').mockImplementation(done);
  jest.spyOn(console, 'error').mockImplementation(done);
  await jest.isolateModulesAsync(async () => {
    const { finished } = (await import(`../scripts/${script}`)) as { finished: Promise<void> };
    await finished;
  });
  return printed.join('\n');
};

beforeEach(() => {
  jest.spyOn(globalThis, 'fetch').mockImplementation(answer as typeof fetch);
  world.webhook = old;
  world.jurisdiction = 'eu';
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
});

it('moves nothing when the data is elsewhere or the bot is awake', async () => {
  world.jurisdiction = '';
  await expect(run('switch-production', '--now')).resolves.toContain('in the EU');
  world.jurisdiction = 'eu';
  world.secrets.delete('BOT_STANDBY');
  await expect(run('switch-production', '--now')).resolves.toContain('not waiting');
  expect(world.steps).toEqual([]);
  expect(world.webhook).toBe(old);
});

it('moves Telegram before waking the bot', async () => {
  await expect(run('switch-production', '--now')).resolves.toMatch(/now points to this bot$/);
  expect(world.steps).toEqual([
    'put BOT_STANDBY',
    'put TELEGRAM_WEBHOOK_SECRET',
    'webhook own',
    'delete BOT_STANDBY',
  ]);
  expect(process.exitCode).toBeUndefined();
  await expect(run('switch-production', '--now')).resolves.toContain('Nothing else to do');
  expect(world.steps).toEqual([]);
});

it('registers the commands when only the last step was missing', async () => {
  mockMenus.mockRejectedValueOnce(new Error('offline'));
  await expect(run('switch-production', '--now')).resolves.toContain('The operation failed');
  expect(process.exitCode).toBe(1);
  mockMenus.mockClear();
  await run('switch-production', '--now');
  expect(mockMenus).toHaveBeenCalledTimes(1);
});

it('finishes a switch interrupted before waking the bot', async () => {
  await run('switch-production', '--now');
  world.secrets.set('BOT_STANDBY', 'true');
  await expect(run('switch-production', '--now')).resolves.toMatch(/now points to this bot$/);
  expect(world.secrets.has('BOT_STANDBY')).toBe(false);
});
