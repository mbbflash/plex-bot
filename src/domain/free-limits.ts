/** Il piano gratuito conta tutto l'account; ogni giorno riparte a mezzanotte UTC, tranne lo spazio. */
const freeLimits = {
  requests: { max: 100_000, text: 'Richieste al bot' },
  activations: { max: 100_000, text: 'Attivazioni del bot' },
  duration: { max: 13_000, text: 'Tempo di lavoro del bot', unit: 'GB-s' },
  rowsRead: { max: 5_000_000, text: 'Letture dal database' },
  rowsWritten: { max: 100_000, text: 'Scritture nel database' },
  // Non si azzera: si libera solo cancellando dati.
  storage: { max: 5_000, text: 'Spazio del database', unit: 'MB', lasting: true },
} satisfies Record<string, { max: number; text: string; unit?: string; lasting?: boolean }>;

export type LimitName = keyof typeof freeLimits;
export const limitNames = Object.keys(freeLimits) as LimitName[];
/** Lo spazio è in MB; `yesterday` manca per ciò che non si azzera. */
export type Usage = Record<LimitName, { today: number; yesterday?: number }>;

/** I livelli di cui si avvisa, dal più grave. */
export const alertLevels = [100, 90, 50] as const;
export type AlertLevel = (typeof alertLevels)[number];

export const isLasting = (name: LimitName): boolean => 'lasting' in freeLimits[name];

/** Per difetto: 89,9% non deve sembrare già 90%. */
export const usedPercent = (name: LimitName, value: number): number =>
  Math.floor((value / freeLimits[name].max) * 100);

const amount = new Intl.NumberFormat('it-IT', { maximumFractionDigits: 0, useGrouping: 'always' });
const clock = new Intl.DateTimeFormat('it-IT', {
  timeZone: 'Europe/Rome',
  hour: '2-digit',
  minute: '2-digit',
});

const DAY_MS = 86_400_000;
/** Mezzanotte UTC in ora italiana: le 01:00 d'inverno, le 02:00 d'estate. */
const resetTime = (now: number) => clock.format((Math.floor(now / DAY_MS) + 1) * DAY_MS);

const percentText = (name: LimitName, value: number) =>
  value > 0 && usedPercent(name, value) === 0 ? 'meno dell’1%' : `${usedPercent(name, value)}%`;

const alertLine = (name: LimitName, value: number) => {
  const limit = freeLimits[name];
  const unit = 'unit' in limit ? ` ${limit.unit}` : '';
  return `• ${limit.text} ${usedPercent(name, value)}% (${amount.format(value)} di ${amount.format(limit.max)}${unit})`;
};

const titles: Record<AlertLevel, string> = {
  100: '⛔ Limite gratuito raggiunto',
  90: '🚨 Limite gratuito quasi finito',
  50: 'ℹ️ Consumo gratuito oltre la metà',
};
const dailyAdvice: Record<AlertLevel, (time: string) => string> = {
  100: (time) =>
    `Il bot può non rispondere fino alle ${time}, poi riparte da solo, senza spese. I messaggi scritti nel frattempo non si perdono; Telegram li conserva fino a 24 ore.`,
  90: (time) => `Al 100% il bot si ferma da solo, senza spese. Si azzera alle ${time}.`,
  50: (time) => `Per ora non serve fare nulla. Si azzera alle ${time}.`,
};
const lastingAdvice: Record<AlertLevel, string> = {
  100: 'Il bot non riesce più a salvare nulla, senza spese. Lo spazio non si azzera da solo; bisogna cancellare dati da Cloudflare.',
  90: 'Al 100% il bot non riesce più a salvare nulla, senza spese. Lo spazio non si azzera da solo; bisogna cancellare dati da Cloudflare.',
  50: 'Per ora non serve fare nulla, ma lo spazio non si azzera da solo.',
};

export interface UsageAlert {
  name: LimitName;
  level: AlertLevel;
  value: number;
}

/** Un solo messaggio, dal più grave; le righe con lo stesso consiglio stanno insieme. */
export const usageAlertText = (alerts: UsageAlert[], now: number): string =>
  alertLevels
    .flatMap((level) =>
      [false, true].map((lasting) => ({
        level,
        lasting,
        found: alerts.filter((item) => item.level === level && isLasting(item.name) === lasting),
      }))
    )
    .filter(({ found }) => found.length)
    .map(({ level, lasting, found }) =>
      [
        titles[level],
        ...found.map(({ name, value }) => alertLine(name, value)),
        '',
        lasting ? lastingAdvice[level] : dailyAdvice[level](resetTime(now)),
      ].join('\n')
    )
    .join('\n\n');

const light = (percent: number) => {
  if (percent >= 90) {
    return '🔴';
  }
  return percent >= 50 ? '🟡' : '🟢';
};

export const usageSummary = (usage: Usage, now: number): string =>
  [
    '📊 Limiti gratuiti di Cloudflare',
    ...limitNames.map((name) => {
      const { today, yesterday } = usage[name];
      const before = yesterday === undefined ? '' : ` (ieri ${percentText(name, yesterday)})`;
      return `${light(usedPercent(name, today))} ${freeLimits[name].text} ${percentText(name, today)}${before}`;
    }),
    '',
    `Conta tutto l’account, con qualche minuto di ritardo. Si azzera alle ${resetTime(now)}, tranne lo spazio. Al 100% il bot si ferma, senza spese.`,
  ].join('\n');
