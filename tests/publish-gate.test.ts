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

type Answers = { staged?: number; pull?: number; main?: number; sameFiles?: boolean };
const github = (tip: string, { staged = 1, pull = 1, main = 0, sameFiles = true }: Answers = {}) =>
  jest.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input);
    if (url.endsWith('/commits/main')) {
      const parents = [{ sha: 'base' }, { sha: 'pull' }];
      return Response.json({ sha: tip, parents, commit: { tree: { sha: 'files' } } });
    }
    if (url.endsWith('/commits/pull')) {
      const tree = { sha: sameFiles ? 'files' : 'other' };
      return Response.json({ sha: 'pull', parents: [], commit: { tree } });
    }
    if (url.includes('/publish.yml/')) {
      return Response.json({ total_count: staged });
    }
    return Response.json({ total_count: url.endsWith('head_sha=pull') ? pull : main });
  });
afterEach(() => jest.restoreAllMocks());

it('publishes production from the latest commit already on staging', async () => {
  const fetcher = github(sha);
  await expect(assertPublishable(run)).resolves.toBeUndefined();
  expect(String(fetcher.mock.lastCall?.[0])).toContain(
    `publish.yml/runs?status=success&event=push&branch=main&head_sha=${sha}`
  );
});

it.each([
  ['duckyb', 'duckyb'],
  ['mbbflash', 'duckyb'],
])('lets %s start and %s run it again', async (starter, repeater) => {
  github(sha);
  const values = { ...run, GITHUB_ACTOR: starter, GITHUB_TRIGGERING_ACTOR: repeater };
  await expect(assertPublishable(values)).resolves.toBeUndefined();
});

it('publishes staging without asking for a previous run', async () => {
  github(sha, { staged: 0 });
  const push = { ...run, GITHUB_EVENT_NAME: 'push', GITHUB_ACTOR: 'friend' };
  await expect(assertPublishable(push)).resolves.toBeUndefined();
});

it.each([
  ['an old commit', { GITHUB_EVENT_NAME: 'push', GITHUB_SHA: 'old' }, 'not the latest'],
  ['a run started by someone else', { GITHUB_ACTOR: 'friend' }, 'This account'],
  ['a run repeated by someone else', { GITHUB_TRIGGERING_ACTOR: 'friend' }, 'This account'],
  ['a missing account', { GITHUB_ACTOR: undefined }, 'This account'],
  ['a different go-ahead', { REQUESTED_COMMIT: 'b'.repeat(40) }, 'new one'],
  ['a missing commit', { REQUESTED_COMMIT: '' }, 'new one'],
])('refuses %s', async (_, values, message) => {
  github(sha);
  await expect(assertPublishable({ ...run, ...values })).rejects.toThrow(message);
});

it('refuses a commit never tried on staging', async () => {
  github(sha, { staged: 0 });
  await expect(assertPublishable(run)).rejects.toThrow('not passed its trial');
});

const staging = { ...run, GITHUB_EVENT_NAME: 'push' };
it.each([
  ['no check passed', { pull: 0 }],
  ['the checked files are not the merged ones', { sameFiles: false }],
])('refuses both bots when %s', async (_, answers) => {
  github(sha, answers);
  await expect(assertPublishable(staging)).rejects.toThrow('have not passed');
  await expect(assertPublishable(run)).rejects.toThrow('have not passed');
});

it('accepts the checks of main when the pull request had other files', async () => {
  github(sha, { sameFiles: false, main: 1 });
  await expect(assertPublishable(staging)).resolves.toBeUndefined();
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

it('tries staging after publishing it and writes to the repository only after production', () => {
  const workflow = readFileSync('.github/workflows/publish.yml', 'utf8');
  expect(workflow).toContain("|| 'deploy:cloudflare -- --exercise'");
  const [, release, check] = workflow.split(/^  (?:release|check):$/m);
  expect(workflow.match(/: write/g)).toHaveLength(1);
  expect(release).toContain('contents: write');
  expect(release).not.toContain('secrets.');
  for (const job of [release, check]) {
    expect(job).toContain('needs: publish');
    expect(job).toContain("if: ${{ github.event_name == 'workflow_dispatch' }}");
  }
});
