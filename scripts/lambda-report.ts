export interface LambdaMeasure {
  operation: string;
  cold: boolean;
  cpu: number;
  /** Durata vista da AWS, compreso l'avvio quando è a freddo. */
  duration: number;
  memory: number;
  failed: boolean;
}

const numberAfter = (report: string, name: string) =>
  Number(report.match(new RegExp(`\\t${name}: ([\\d.]+)`))?.[1] ?? 0);

/** Unisce la riga scritta dal bot, l'eventuale errore e il REPORT di AWS della stessa esecuzione. */
export const lambdaMeasures = (messages: string[]): LambdaMeasure[] => {
  const failures = new Set(
    messages.flatMap((text) => text.match(/^\S+\t([\w-]+)\tERROR\tInvoke Error/)?.[1] ?? [])
  );
  const operations = new Map<string, Pick<LambdaMeasure, 'operation' | 'cold' | 'cpu'>>();
  for (const message of messages) {
    const [, id, json] = message.match(/^\S+\t([\w-]+)\tINFO\t(\{"operation".*\})\s*$/) ?? [];
    if (id) {
      operations.set(id, JSON.parse(json));
    }
  }
  return messages.flatMap((message) => {
    const id = message.match(/^REPORT RequestId: ([\w-]+)/)?.[1];
    if (!id) {
      return [];
    }
    const found = operations.get(id);
    const failed = failures.has(id) || /\tStatus: (?:timeout|error)/.test(message);
    // Le esecuzioni rifiutate o di preparazione non hanno un nome: contano solo se fallite.
    if (!found && !failed) {
      return [];
    }
    return [
      {
        operation: found?.operation ?? 'interrotta',
        cold: found?.cold ?? false,
        cpu: found?.cpu ?? 0,
        duration: numberAfter(message, 'Duration') + numberAfter(message, 'Init Duration'),
        memory: numberAfter(message, 'Max Memory Used'),
        failed,
      },
    ];
  });
};

const median = (values: number[]) => values.toSorted((a, b) => a - b)[values.length >> 1] ?? 0;

export const lambdaReport = (measures: LambdaMeasure[]) => {
  const names = measures.map(({ operation, cold }) => `${operation}${cold ? ', a freddo' : ''}`);
  return [...new Set(names)].toSorted().map((operazione) => {
    const group = measures.filter((_, index) => names[index] === operazione);
    const cpu = group.map((measure) => measure.cpu);
    const duration = group.map((measure) => Math.round(measure.duration));
    return {
      operazione,
      volte: group.length,
      'CPU mediana ms': median(cpu),
      'CPU massima ms': Math.max(...cpu),
      'durata mediana ms': median(duration),
      'durata massima ms': Math.max(...duration),
      'memoria MB': Math.max(...group.map((measure) => measure.memory)),
      errori: group.filter(({ failed }) => failed).length,
    };
  });
};
