export const runWithConcurrency = async (
  jobs: (() => Promise<void>)[],
  limit: number
): Promise<void> => {
  let next = 0;
  const worker = async (): Promise<void> => {
    while (next < jobs.length) {
      const job = jobs[next++];
      await job();
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, jobs.length) }, worker));
};
