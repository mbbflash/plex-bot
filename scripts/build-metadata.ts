import { execFileSync } from 'node:child_process';
import { romeDay } from '../src/domain/calendar-day';
import { assert } from './checks';
import { releasedVersion, type VersionFiles } from './version-policy';

export const git = (...args: string[]): string =>
  execFileSync('git', args, { encoding: 'utf8' }).trim();

/** Numero di build e giorno del rilascio, inseriti nel codice senza toccare i file del progetto. */
export const buildDefines = (count: string, now: Date): string[] => {
  assert(
    /^[1-9]\d*$/.test(count) && Number.isSafeInteger(Number(count)),
    'Git does not return the number of commits'
  );
  return [
    '--define',
    `BOT_BUILD_NUMBER:${count}`,
    '--define',
    `BOT_RELEASE_DATE:"${romeDay(now)}"`,
  ];
};

export const currentBuild = (now = new Date()): string[] => {
  assert(
    git('rev-parse', '--is-shallow-repository') === 'false',
    'The build number needs the full history; run: git fetch --unshallow'
  );
  return buildDefines(git('rev-list', '--count', 'HEAD'), now);
};

/** In produzione va solo codice già in un commit, con la versione datata nel changelog. */
export const assertRelease = (status: string, files: VersionFiles) => {
  assert(!status, 'Production is published only from committed code; git status must be clean');
  let released = false;
  try {
    released = releasedVersion(files);
  } catch (error) {
    assert(false, (error as Error).message);
  }
  assert(
    released,
    'The first version in CHANGELOG.md is not released yet; date it before publishing production'
  );
};
