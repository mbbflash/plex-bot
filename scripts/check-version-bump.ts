import { git } from './build-metadata';
import { checkVersionPolicy } from './version-policy';

const base = process.env.PR_BASE_SHA ?? '';
const head = process.env.PR_HEAD_SHA ?? '';
if (![base, head].every((sha) => /^[a-f0-9]{40}$/.test(sha))) {
  throw new Error('Version check requires valid PR base and head SHAs');
}
const path = 'src/domain/app-version.ts';
const subjects = [
  ...git('log', '--format=%s', `${base}..${head}`).split('\n'),
  process.env.PR_TITLE ?? '',
];
const hasBase = git('ls-tree', '--name-only', base, '--', path) === path;
const hasHead = git('ls-tree', '--name-only', head, '--', path) === path;
checkVersionPolicy(
  subjects,
  hasBase ? git('show', `${base}:${path}`) : undefined,
  hasHead ? git('show', `${head}:${path}`) : ''
);
