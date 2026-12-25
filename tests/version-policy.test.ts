import { readFileSync } from 'node:fs';
import { appVersion, fallbackReleaseDate } from '../src/domain/app-version';
import { checkVersionPolicy } from '../scripts/version-policy';

const read = (path: string) => readFileSync(path, 'utf8');
const files = (version: string, date?: string, older = '') => ({
  source: `export const version = '${version}';\nexport const fallbackReleaseDate = '${date ?? '2026-12-25'}';`,
  changelog: `# Changelog\n\n## [${version}] - ${date ?? 'non rilasciata'}\n\n- Voce\n${older}`,
});
const released = files('3.0.0', '2026-12-30');
const pending = (version: string) => files(version, undefined, '\n## [3.0.0] - 2026-12-30\n');

it.each([
  ['fix: repair', '3.0.1'],
  ['feat: add', '3.1.0'],
  ['feat(bot): add', '3.1.0'],
  ['feat!: replace', '4.0.0'],
  ['refactor!: replace', '4.0.0'],
  ['fix: repair', '3.1.0'],
])('accepts %s with version %s', (subject, version) => {
  expect(() => checkVersionPolicy([subject], released, pending(version))).not.toThrow();
});

it.each([
  ['fix: repair', '3.0.0'],
  ['feat: add', '3.0.1'],
  ['feat!: replace', '3.1.0'],
  ['fix: repair', '2.9.9'],
])('rejects %s with version %s', (subject, version) => {
  expect(() => checkVersionPolicy([subject], released, pending(version))).toThrow('too small');
});

it('lets several changes share the version being prepared', () => {
  const next = pending('3.1.0');
  const updated = { ...next, changelog: next.changelog.replace('- Voce', '- Voce\n- Altra') };
  expect(() => checkVersionPolicy(['feat: another'], next, updated)).not.toThrow();
  expect(() => checkVersionPolicy(['feat: another'], next, next)).toThrow('require an entry');
  expect(() => checkVersionPolicy(['feat!: another'], next, updated)).toThrow('too small');
});

it('leaves maintenance changes alone', () => {
  expect(() => checkVersionPolicy(['chore: tidy', 'docs: note'], released, released)).not.toThrow();
});

it('requires a dated and higher version for a production release', () => {
  const release = files('3.1.0', '2027-01-10');
  expect(() => checkVersionPolicy(['chore: tidy'], released, release, true)).not.toThrow();
  expect(() => checkVersionPolicy(['chore: tidy'], released, pending('3.1.0'), true)).toThrow(
    'dated version'
  );
  expect(() => checkVersionPolicy(['chore: tidy'], released, released, true)).toThrow('too small');
});

it('continues from the older versions with two numbers', () => {
  const old = { source: files('2.6', '2026-10-16').source };
  expect(() => checkVersionPolicy(['feat: new'], old, files('3.0.0'))).not.toThrow();
  expect(() => checkVersionPolicy(['feat: new'], old, files('2.6.1'))).toThrow('too small');
  expect(() => checkVersionPolicy(['feat: new'], {}, files('1.0.0'))).not.toThrow();
});

it('rejects version, changelog and dates that disagree', () => {
  const { source } = files('3.1.0', '2027-01-10');
  const check = (head: { source: string; changelog?: string }) => () =>
    checkVersionPolicy(['chore: tidy'], released, head);
  expect(check({ source })).toThrow('must match');
  expect(check({ source, changelog: pending('3.0.1').changelog })).toThrow('must match');
  expect(check({ source, changelog: files('3.1.0', '2027-01-11').changelog })).toThrow(
    'Release date'
  );
  expect(check({ ...files('3.1.0'), source: source.replace('01-10', '02-30') })).toThrow('Invalid');
  expect(check(files('3.1'))).toThrow('must match');
});

it('keeps the project files on one version', () => {
  const changelog = read('CHANGELOG.md');
  const headings = changelog.match(/^## .*$/gm) ?? [];
  const versions = headings.map((heading) =>
    heading.match(/^## \[(\d+)\.(\d+)\.(\d+)\] - (?:\d{4}-\d{2}-\d{2}|non rilasciata)/)
  );
  expect(versions).not.toContain(null);
  const weights = versions.map((match) => Number(match![1]) * 1e6 + +match![2] * 1e3 + +match![3]);
  expect(weights).toEqual([...new Set(weights)].toSorted((a, b) => b - a));
  const current = { source: read('src/domain/app-version.ts'), changelog };
  expect(() => checkVersionPolicy([], {}, current)).not.toThrow();
  expect(JSON.parse(read('package.json')).version).toBe(appVersion.version);
  expect(JSON.parse(read('package-lock.json')).version).toBe(appVersion.version);
  expect(fallbackReleaseDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
});
