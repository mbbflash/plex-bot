type Version = [major: number, minor: number, patch: number];

export type VersionFiles = { source?: string; changelog?: string };

const validDate = (date: string) =>
  !Number.isNaN(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date;

// Le versioni fino alla 2.15 avevano due numeri; il terzo vale zero.
const sourceVersion = (source: string) => {
  const version = source.match(/export const version = ['"](\d+)\.(\d+)(?:\.(\d+))?['"]/);
  const date = source.match(/export const fallbackReleaseDate = ['"](\d{4}-\d{2}-\d{2})['"]/);
  if (!version || !date || !validDate(date[1])) {
    throw new Error('Invalid application version or fallback date');
  }
  const parts = [version[1], version[2], version[3] ?? 0].map(Number) as Version;
  return { parts, complete: version[3] !== undefined, date: date[1] };
};

const changelogVersions = (changelog: string) =>
  [
    ...changelog.matchAll(
      /^## \[(\d+)\.(\d+)\.(\d+)\] - (\d{4}-\d{2}-\d{2}|non rilasciata)(?: \(ricostruita\))?$/gm
    ),
  ].map((match) => ({
    parts: match.slice(1, 4).map(Number) as Version,
    date: match[4] === 'non rilasciata' ? undefined : match[4],
  }));

// Indica il numero più importante che è aumentato; 3 se la versione non è salita.
const increasedPart = (previous: Version, next: Version) => {
  const index = next.findIndex((part, position) => part !== previous[position]);
  return index === -1 || next[index] < previous[index] ? 3 : index;
};

const requiredPart = (subjects: string[]) => {
  const uses = (pattern: RegExp) => subjects.some((subject) => pattern.test(subject));
  if (uses(/^[a-z]+(?:\([^\r\n)]+\))?!:/)) {
    return 0;
  }
  if (uses(/^feat(?:\([^\r\n)]+\))?:/)) {
    return 1;
  }
  return uses(/^fix(?:\([^\r\n)]+\))?:/) ? 2 : undefined;
};

const readHead = ({ source = '', changelog = '' }: VersionFiles) => {
  const next = sourceVersion(source);
  const latest = changelogVersions(changelog)[0];
  if (!next.complete || latest?.parts.join('.') !== next.parts.join('.')) {
    throw new Error('Application version must match the first version in CHANGELOG.md');
  }
  if (latest.date && latest.date !== next.date) {
    throw new Error('Release date must match the first version in CHANGELOG.md');
  }
  return { ...next, released: latest.date !== undefined };
};

/** Vero quando la prima versione del changelog ha una data e coincide con quella del codice. */
export const releasedVersion = (files: VersionFiles): boolean => readHead(files).released;

export const checkVersionPolicy = (
  subjects: string[],
  base: VersionFiles,
  head: VersionFiles,
  release = false
) => {
  const next = readHead(head);
  const required = requiredPart(subjects);
  if (required !== undefined && base.changelog === head.changelog) {
    throw new Error('Features and fixes require an entry in CHANGELOG.md');
  }
  if (release && !next.released) {
    throw new Error('A production release requires a dated version in CHANGELOG.md');
  }
  const released = changelogVersions(base.changelog ?? '').find(({ date }) => date);
  const previous = released?.parts ?? (base.source && sourceVersion(base.source).parts);
  const minimum = required ?? (release ? 2 : undefined);
  if (previous && minimum !== undefined && increasedPart(previous, next.parts) > minimum) {
    throw new Error('Version increment is too small for the changes since the last release');
  }
};
