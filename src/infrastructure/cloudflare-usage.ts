import { limitNames, type LimitName, type Usage } from '../domain/free-limits';
import { boundedText } from './bounded-body';
import { globalFetch } from './global-fetch';

export interface UsageConfig {
  account: string;
  /** Token con il solo permesso di leggere le statistiche dell'account. */
  token: string;
}

const TIMEOUT_MS = 10_000;
const MAX_ANSWER_BYTES = 512 * 1024;
const DAY_MS = 86_400_000;

/** Senza token il controllo non esiste e il bot funziona lo stesso. */
export const usageConfig = (
  values: Record<string, string | undefined>
): UsageConfig | undefined => {
  const token = values.CLOUDFLARE_ANALYTICS_TOKEN?.trim();
  return token ? { account: values.CLOUDFLARE_ACCOUNT_ID?.trim() ?? '', token } : undefined;
};

/** Un solo giro di rete per tutti i limiti, da ieri a oggi, sommando ogni Worker dell'account. */
const query = `query Usage($account: string!, $from: Date!) {
  viewer {
    accounts(filter: { accountTag: $account }) {
      workers: workersInvocationsAdaptive(limit: 10, filter: { date_geq: $from }) {
        dimensions { date }
        sum { requests }
      }
      objects: durableObjectsInvocationsAdaptiveGroups(limit: 10, filter: { date_geq: $from }) {
        dimensions { date }
        sum { requests }
      }
      activity: durableObjectsPeriodicGroups(limit: 10, filter: { date_geq: $from }) {
        dimensions { date }
        sum { duration rowsRead rowsWritten }
      }
      storage: durableObjectsSqlStorageGroups(limit: 1000, filter: { date_geq: $from }) {
        dimensions { date namespaceId }
        max { storedBytes }
      }
    }
  }
}`;

interface Group {
  dimensions: { date: string; namespaceId?: string };
  sum?: Record<string, unknown>;
  max?: Record<string, unknown>;
}

/** Un dato mancante non vale zero: farebbe credere che vada tutto bene. */
const amount = (value: unknown): number => {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw new Error('Invalid usage data');
  }
  return value;
};

const storedMegabytes = (groups: Group[]): number => {
  const latest = new Map<string, Group>();
  for (const group of groups) {
    const id = String(group.dimensions.namespaceId);
    if ((latest.get(id)?.dimensions.date ?? '') < group.dimensions.date) {
      latest.set(id, group);
    }
  }
  return (
    [...latest.values()].reduce((total, { max }) => total + amount(max?.storedBytes), 0) / 1_000_000
  );
};

const daily: Record<Exclude<LimitName, 'storage'>, { from: string; field: string }> = {
  requests: { from: 'workers', field: 'requests' },
  activations: { from: 'objects', field: 'requests' },
  duration: { from: 'activity', field: 'duration' },
  rowsRead: { from: 'activity', field: 'rowsRead' },
  rowsWritten: { from: 'activity', field: 'rowsWritten' },
};

const day = (time: number) => new Date(time).toISOString().slice(0, 10);

/** Il consumo contato da Cloudflare. Lancia un errore se la risposta non è completa. */
export const readUsage = async (
  { account, token }: UsageConfig,
  now = Date.now(),
  fetcher: typeof fetch = globalFetch
): Promise<Usage> => {
  // Valori sbagliati fermano questo controllo, mai l'avvio del bot.
  if (!/^[\w-]{30,200}$/.test(token) || !/^[a-f\d]{32}$/.test(account)) {
    throw new Error('Invalid usage configuration');
  }
  const [today, yesterday] = [day(now), day(now - DAY_MS)];
  const response = await fetcher('https://api.cloudflare.com/client/v4/graphql', {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ query, variables: { account, from: yesterday } }),
    redirect: 'error',
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const text = await boundedText(response, MAX_ANSWER_BYTES);
  if (!response.ok) {
    throw new Error('Usage unavailable');
  }
  const answer = JSON.parse(text) as {
    data?: { viewer?: { accounts?: Record<string, Group[] | undefined>[] } } | null;
    errors?: unknown[] | null;
  };
  const found = answer.data?.viewer?.accounts?.[0];
  if (answer.errors?.length || !found) {
    throw new Error('Usage unavailable');
  }
  const groups = (name: string): Group[] => {
    const list = found[name];
    if (!Array.isArray(list)) {
      throw new Error('Invalid usage data');
    }
    return list;
  };
  const total = (name: keyof typeof daily, date: string) =>
    groups(daily[name].from)
      .filter((group) => group.dimensions.date === date)
      .reduce((sum, group) => sum + amount(group.sum?.[daily[name].field]), 0);
  return Object.fromEntries(
    limitNames.map((name) => [
      name,
      name === 'storage'
        ? { today: storedMegabytes(groups('storage')) }
        : { today: total(name, today), yesterday: total(name, yesterday) },
    ])
  ) as Usage;
};
