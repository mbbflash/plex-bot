export const createSerialQueue = () => {
  let tail: Promise<unknown> = Promise.resolve();
  return <T>(operation: () => Promise<T>): Promise<T> => {
    const result = tail.then(operation);
    tail = result.catch(() => undefined);
    return result;
  };
};

export const serializeBotUpdate = createSerialQueue();
export const serializeSheetMutation = createSerialQueue();
