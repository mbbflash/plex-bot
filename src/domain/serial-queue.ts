export const createSerialQueue = () => {
  let tail: Promise<unknown> = Promise.resolve();
  const enqueue = <T>(operation: () => Promise<T>): Promise<T> => {
    const result = tail.then(operation);
    tail = result.catch(() => undefined);
    return result;
  };
  return Object.assign(enqueue, {
    reset: () => {
      tail = Promise.resolve();
    },
  });
};

export const serializeBotUpdate = createSerialQueue();
export const serializeSheetMutation = createSerialQueue();

/**
 * Cloudflare può interrompere un'esecuzione a metà e ricreare il bot nello stesso processo: la sua
 * ultima operazione non finirebbe mai e bloccherebbe la coda del bot nuovo.
 */
export const resetSerialQueues = (): void => {
  serializeBotUpdate.reset();
  serializeSheetMutation.reset();
};
