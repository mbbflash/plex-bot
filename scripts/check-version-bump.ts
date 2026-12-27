import { git } from './build-metadata';
import { checkVersionPolicy, type VersionFiles } from './version-policy';

const base = process.env.PR_BASE_SHA ?? '';
const head = process.env.PR_HEAD_SHA ?? '';
if (![base, head].every((sha) => /^[a-f0-9]{40}$/.test(sha))) {
  throw new Error('Version check requires valid PR base and head SHAs');
}
const subjects = [
  ...git('log', '--format=%s', `${base}..${head}`).split('\n'),
  process.env.PR_TITLE ?? '',
];
const fileAt = (sha: string, path: string) =>
  git('ls-tree', '--name-only', sha, '--', path) === path
    ? git('show', `${sha}:${path}`)
    : undefined;
const versionFiles = (sha: string): VersionFiles => ({
  source: fileAt(sha, 'src/domain/app-version.ts'),
  changelog: fileAt(sha, 'CHANGELOG.md'),
});
checkVersionPolicy(
  subjects,
  versionFiles(base),
  versionFiles(head),
  process.env.PR_BASE_REF === 'main'
);
