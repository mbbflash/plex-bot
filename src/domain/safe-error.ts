const errorCode = (error: object): string | number | undefined => {
  const { error_code: telegram, code } = error as { error_code?: unknown; code?: unknown };
  const value = telegram ?? code;
  return typeof value === 'number' || (typeof value === 'string' && /^\w{1,40}$/.test(value))
    ? value
    : undefined;
};

/** Copia di un errore adatta ai log: restano solo tipo, codice e righe del programma. */
export const safeError = (error: unknown): Error => {
  // grammY avvolge l'errore vero nel proprio.
  const source = (error as { error?: unknown } | null)?.error ?? error;
  const details = source !== null && typeof source === 'object' ? source : {};
  const name = source instanceof Error ? source.name : 'Error';
  const code = errorCode(details);
  const safe = new Error(`${name}${code === undefined ? '' : ` ${code}`}`);
  const frames = source instanceof Error ? (source.stack ?? '').split('\n') : [];
  safe.stack = [`Error: ${safe.message}`, ...frames.filter((line) => /^\s+at /.test(line))].join(
    '\n'
  );
  return safe;
};

/** Ultimo confine prima del log della piattaforma: l'operazione fallisce, ma senza dati. */
export const withSafeErrors = async <Value>(work: () => Promise<Value>): Promise<Value> => {
  try {
    return await work();
  } catch (error) {
    throw safeError(error);
  }
};

/** Telegram rifiuterebbe lo stesso invio anche al prossimo tentativo; il codice 429 invece passa. */
export const isPermanentTelegramFailure = (error: unknown): boolean =>
  [400, 403].includes(Number((error as { error_code?: unknown } | null)?.error_code));
