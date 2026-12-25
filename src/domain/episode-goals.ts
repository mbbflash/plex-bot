import { randomUUID } from 'node:crypto';
import { validateCell } from './request-actions';
import { formatEpisodeNumber } from './episode-code';
import type { RequestRecord } from './request';

export interface EpisodeGoal {
  id: string;
  user: string;
  chat: number;
  episodes: number[];
  satisfied: number[];
  language: 'it' | 'any';
  generic: boolean;
  status: 'active' | 'satisfied' | 'paused' | 'denied';
  source: 'catalog' | 'manual';
  observedAt: string;
}
export const validEpisodes = (episodes: unknown, limit = 200): episodes is number[] =>
  Array.isArray(episodes) &&
  episodes.length <= limit &&
  episodes.every((n) => Number.isSafeInteger(n) && n > 0 && n <= 10_000) &&
  new Set(episodes).size === episodes.length;

export const parseEpisodes = (text: string): number[] | undefined => {
  const result = new Set<number>();
  const pieces = text
    .trim()
    .replace(/[–—]/g, '-')
    .split(/[,;\s]+/);
  for (const piece of pieces) {
    const match = piece.match(/^(?:E)?(\d+)(?:-(?:E)?(\d+))?$/i);
    if (!match) {
      return undefined;
    }
    const from = Number(match[1]),
      to = Number(match[2] ?? match[1]);
    if (from < 1 || to < from || to > 10_000 || to - from >= 200) {
      return undefined;
    }
    for (let n = from; n <= to; n++) {
      result.add(n);
    }
    if (result.size > 200) {
      return undefined;
    }
  }
  return result.size ? [...result].toSorted((a, b) => a - b) : undefined;
};

export const episodeList = (episodes: number[]): string => {
  const sorted = [...episodes].toSorted((a, b) => a - b);
  const ranges: string[] = [];
  for (let i = 0; i < sorted.length; i++) {
    const first = sorted[i];
    let last = first;
    while (sorted[i + 1] === last + 1) {
      last = sorted[++i];
    }
    ranges.push(
      first === last
        ? formatEpisodeNumber(first)
        : `${formatEpisodeNumber(first)}–${formatEpisodeNumber(last)}`
    );
  }
  return ranges.join(', ') || 'stagione non verificata';
};

export function assertEpisodeGoals(goals: unknown): asserts goals is EpisodeGoal[] {
  if (
    !Array.isArray(goals) ||
    goals.some(
      (goal) =>
        !goal ||
        typeof goal.id !== 'string' ||
        !/^\d+$/.test(goal.user) ||
        !Number.isSafeInteger(goal.chat) ||
        !validEpisodes(goal.episodes) ||
        !validEpisodes(goal.satisfied) ||
        goal.satisfied.some((n: number) => !goal.episodes.includes(n)) ||
        !['it', 'any'].includes(goal.language) ||
        typeof goal.generic !== 'boolean' ||
        (!goal.generic && !goal.episodes.length) ||
        !['active', 'satisfied', 'paused', 'denied'].includes(goal.status) ||
        !['catalog', 'manual'].includes(goal.source) ||
        !Number.isFinite(Date.parse(goal.observedAt))
    )
  ) {
    throw new Error('Invalid episode goals');
  }
  if (new Set(goals.map((goal) => goal.id)).size !== goals.length) {
    throw new Error('Duplicate episode goals');
  }
}
export const goalsFromCell = (cell?: string): EpisodeGoal[] => {
  if (!cell) {
    return [];
  }
  const data = JSON.parse(cell) as { version: unknown; goals: unknown };
  if (!data || data.version !== 2) {
    throw new Error('Invalid episode goals');
  }
  assertEpisodeGoals(data.goals);
  return data.goals;
};
export const goalsCell = (goals: EpisodeGoal[]): string => {
  assertEpisodeGoals(goals);
  return validateCell(JSON.stringify({ version: 2, goals }));
};
export const remainingEpisodes = (goal: EpisodeGoal): number[] =>
  goal.episodes.filter((n) => !goal.satisfied.includes(n));
export const newGoal = (goal: Omit<EpisodeGoal, 'id' | 'satisfied' | 'status'>): EpisodeGoal => ({
  ...goal,
  id: randomUUID(),
  satisfied: [],
  status: 'active',
});
export const mergeGoal = (cell: string | undefined, goal: EpisodeGoal): string => {
  const goals = goalsFromCell(cell);
  const equal = goals.some(
    (item) =>
      item.user === goal.user &&
      item.language === goal.language &&
      item.generic === goal.generic &&
      item.status !== 'denied' &&
      JSON.stringify(item.episodes) === JSON.stringify(goal.episodes)
  );
  if (!equal) {
    goals.push(goal);
  }
  return goalsCell(goals);
};
export const personalRequest = (request: RequestRecord, user: string): RequestRecord => {
  if (!request.episode_goals || request.status === 'annullata') {
    return request;
  }
  const goals = goalsFromCell(request.episode_goals).filter((goal) => goal.user === user);
  if (!goals.length) {
    return request;
  }
  const completed = goals.length > 0 && goals.every((goal) => goal.status === 'satisfied');
  const denied = goals.length > 0 && goals.every((goal) => goal.status === 'denied');
  return {
    ...request,
    aggregate_status: request.status,
    episode_goals: goalsCell(goals),
    status: completed
      ? 'completata'
      : denied
        ? 'declinata'
        : goals.some((goal) => goal.status === 'paused')
          ? 'attesa'
          : '',
  };
};
