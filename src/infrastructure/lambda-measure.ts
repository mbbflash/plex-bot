let cold = true;

/** Nome, CPU e durata di un'operazione nei log di staging: mai testi, ID o altri dati. */
export const measured = async <Value>(
  operation: string,
  work: () => Promise<Value>
): Promise<Value> => {
  const start = performance.now();
  // A freddo la CPU parte da zero, così comprende anche il caricamento del codice.
  const before = cold ? undefined : process.cpuUsage();
  const wasCold = cold;
  cold = false;
  try {
    return await work();
  } finally {
    const { user, system } = process.cpuUsage(before);
    console.log(
      JSON.stringify({
        operation,
        cold: wasCold,
        cpu: Math.round((user + system) / 1000),
        ms: Math.round(performance.now() - start),
      })
    );
  }
};
