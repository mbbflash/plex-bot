import { romeDay } from '../src/domain/calendar-day';
import { execFileSync } from 'node:child_process';

export const git = (...args: string[]): string =>
  execFileSync('git', args, { encoding: 'utf8' }).trim();

export const buildMetadataSource = (count: string, now: Date): string => {
  if (!/^[1-9]\d*$/.test(count) || !Number.isSafeInteger(Number(count))) {
    throw new Error('Invalid git commit count');
  }
  const date = romeDay(now);
  return `// Generated for deployment; never commit back.\nexport const appBuild = { buildNumber: ${count}, releaseDate: '${date}' };\n`;
};
