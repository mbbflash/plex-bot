import { readFileSync } from 'node:fs';
import { assertPublishable } from '../scripts/publish-gate';

const sha = 'a'.repeat(40);
const run = {
  GITHUB_REPOSITORY: 'owner/bot',
  GITHUB_ACTOR: 'mbbflash',
  GITHUB_TRIGGERING_ACTOR: 'mbbflash',
  GITHUB_EVENT_NAME: 'workflow_dispatch',
  GITHUB_SHA: sha,
  REQUESTED_COMMIT: sha,
};

const github = (tip: string, staged: number) =>
  jest
    .spyOn(globalThis, 'fetch')
    .mockImplementation(async (url) =>
      Response.json(String(url).endsWith('/commits/main') ? { sha: tip } : { total_count: staged })
    );
afterEach(() => jest.restoreAllMocks());

it('publishes production from the latest commit already on staging', async () => {
  const fetcher = github(sha, 1);
  await expect(assertPublishable(run)).resolves.toBeUndefined();
  expect(String(fetcher.mock.calls[1][0])).toContain(
    `event=push&branch=main&status=success&head_sha=${sha}`
  );
});

it.each([
  ['duckyb', 'duckyb'],
  ['mbbflash', 'duckyb'],
])('lets %s start and %s run it again', async (starter, repeater) => {
  github(sha, 1);
  const values = { ...run, GITHUB_ACTOR: starter, GITHUB_TRIGGERING_ACTOR: repeater };
  await expect(assertPublishable(values)).resolves.toBeUndefined();
});

it('publishes staging without asking for a previous run', async () => {
  github(sha, 0);
  const push = { ...run, GITHUB_EVENT_NAME: 'push', GITHUB_ACTOR: 'friend' };
  await expect(assertPublishable(push)).resolves.toBeUndefined();
});

it.each([
  ['an old commit on staging', { GITHUB_EVENT_NAME: 'push', GITHUB_SHA: 'old' }, 'not the latest'],
  ['an old commit or another branch', { GITHUB_SHA: 'old' }, 'not the latest'],
  ['a run started by someone else', { GITHUB_ACTOR: 'friend' }, 'This account'],
  ['a run repeated by someone else', { GITHUB_TRIGGERING_ACTOR: 'friend' }, 'This account'],
  ['a missing account', { GITHUB_ACTOR: undefined }, 'This account'],
  ['a different go-ahead', { REQUESTED_COMMIT: 'b'.repeat(40) }, 'new one'],
  ['a missing commit', { REQUESTED_COMMIT: '' }, 'new one'],
])('refuses %s', async (_, values, message) => {
  github(sha, 1);
  await expect(assertPublishable({ ...run, ...values })).rejects.toThrow(message);
});

it('refuses a commit never tried on staging', async () => {
  github(sha, 0);
  await expect(assertPublishable(run)).rejects.toThrow('not published on staging');
});

it('refuses when GitHub does not answer', async () => {
  jest.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({}, { status: 500 }));
  await expect(assertPublishable(run)).rejects.toThrow('does not answer');
});

const names = (file: string) =>
  [...readFileSync(file, 'utf8').matchAll(/^([A-Z_]+)=/gm)].map(([, name]) => name);

it('gives the workflow every value of the examples', () => {
  const workflow = readFileSync('.github/workflows/publish.yml', 'utf8');
  const expected = [...names('.env.staging.example'), ...names('.env.production.example')];
  // Serve solo ai comandi del database, che si lanciano dal PC.
  for (const name of expected.filter((value) => value !== 'IMPORT_SPREADSHEET_ID')) {
    expect(workflow).toContain(`${name}: \${{ secrets.${name} }}`);
  }
});
