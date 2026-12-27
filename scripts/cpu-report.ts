/** I campi usati di ogni evento di `wrangler tail --format json`. */
export interface TailEvent {
  outcome?: string;
  cpuTime?: number;
  entrypoint?: string;
  event?: { cron?: string } | null;
  logs?: { level?: string; message?: unknown[] }[];
}

export interface Measure {
  operation: string;
  cold: boolean;
  cpu: number;
  outcome: string;
}

/** Telegram rifiuta la conferma di un tocco vecchio o simulato: l'operazione riesce lo stesso. */
const harmless = 'callbackFailure":"acknowledge';

/** Vero se il bot ha scritto un errore o si è interrotto; chi chiude prima la connessione non conta. */
export const isFailure = ({ outcome, logs = [] }: TailEvent): boolean =>
  !['ok', 'canceled'].includes(outcome ?? '') ||
  logs.some(({ level, message }) => level === 'error' && !String(message?.[0]).includes(harmless));

/** Le richieste che il bot dice di aver consegnato nel canale. */
export const deliveries = ({ logs = [] }: TailEvent): number =>
  logs.filter(({ message }) => String(message?.[0]) === '{"delivery":"Delivered"}').length;

/** Wrangler stampa ogni evento su più righe: un oggetto finisce con una graffa a inizio riga. */
export const createEventReader = (onEvent: (event: TailEvent) => void) => {
  let pending = '';
  return (chunk: string) => {
    pending += chunk.replaceAll('\r', '');
    for (let end = pending.indexOf('\n}\n'); end >= 0; end = pending.indexOf('\n}\n')) {
      const text = pending.slice(0, end + 2);
      pending = pending.slice(end + 3);
      onEvent(JSON.parse(text.slice(text.indexOf('{'))) as TailEvent);
    }
  };
};

const botOperation = ({ logs = [] }: TailEvent) => {
  for (const { message } of logs) {
    try {
      const value = JSON.parse(String(message?.[0])) as { operation?: string; cold?: boolean };
      if (value?.operation) {
        return { operation: value.operation, cold: value.cold === true };
      }
    } catch {
      // Gli altri messaggi del bot non sono misure.
    }
  }
};

/** L'ingresso pubblico e il bot sono due esecuzioni distinte, ciascuna con il proprio limite. */
export const measureOf = (event: TailEvent): Measure => {
  const inside = event.entrypoint === 'PlexBotObject' ? 'bot (interrotto subito)' : undefined;
  const outside = event.event?.cron ? 'ingresso (ogni 30 minuti)' : 'ingresso (messaggi)';
  return {
    operation: inside ?? outside,
    cold: false,
    ...botOperation(event),
    cpu: event.cpuTime ?? 0,
    outcome: event.outcome ?? 'unknown',
  };
};

const median = (values: number[]) => values.toSorted((a, b) => a - b)[values.length >> 1] ?? 0;

export const cpuReport = (measures: Measure[], limit = 10) => {
  const groups = new Map<string, Measure[]>();
  for (const measure of measures) {
    const name = `${measure.operation}${measure.cold ? ', a freddo' : ''}`;
    groups.set(name, [...(groups.get(name) ?? []), measure]);
  }
  return [...groups]
    .toSorted(([a], [b]) => a.localeCompare(b))
    .map(([operazione, group]) => {
      const cpu = group.map((measure) => measure.cpu);
      return {
        operazione,
        volte: group.length,
        'mediana ms': median(cpu),
        'massimo ms': Math.max(...cpu),
        [`oltre ${limit} ms`]: cpu.filter((value) => value > limit).length,
        'fermate per CPU': group.filter(({ outcome }) => outcome === 'exceededCpu').length,
        'altri errori': group.filter(({ outcome }) => !['ok', 'exceededCpu'].includes(outcome))
          .length,
      };
    });
};
