const sourceVersion = (source: string) => {
  const version = source.match(/export const version = ['"](\d+)\.(\d+)['"]/);
  const date = source.match(/export const fallbackReleaseDate = ['"](\d{4}-\d{2}-\d{2})['"]/);
  if (!version || !date || new Date(date[1]).toISOString().slice(0, 10) !== date[1]) {
    throw new Error('Invalid application version or fallback date');
  }
  return { major: Number(version[1]), minor: Number(version[2]), date: date[1] };
};

export const checkVersionPolicy = (subjects: string[], base: string | undefined, head: string) => {
  if (!subjects.some((subject) => /^feat(?:\([^\r\n)]+\))?!?:/.test(subject))) {
    return;
  }
  const next = sourceVersion(head);
  if (!base) {
    if (next.major !== 2 || next.minor !== 1) {
      throw new Error('Initial application version must be 2.1');
    }
    return;
  }
  const previous = sourceVersion(base);
  if (
    next.major < previous.major ||
    (next.major === previous.major && next.minor <= previous.minor) ||
    next.date < previous.date
  ) {
    throw new Error('Feature PR requires a version increment and current fallback date');
  }
};
