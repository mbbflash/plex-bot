import { execFileSync } from 'node:child_process';

export const git = (...args: string[]): string =>
  execFileSync('git', args, { encoding: 'utf8' }).trim();

export const buildMetadataSource = (count: string, now: Date): string => {
  if (!/^[1-9]\d*$/.test(count) || !Number.isSafeInteger(Number(count))) {
    throw new Error('Invalid git commit count');
  }
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Rome',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const part = (type: string) => parts.find((value) => value.type === type)?.value;
  const date = `${part('year')}-${part('month')}-${part('day')}`;
  return `// Generated for deployment; never commit back.\nexport const appBuild = { buildNumber: ${count}, releaseDate: '${date}' };\n`;
};
