export const withDrainedWriter = async (
  timeout: number,
  setConcurrency: (value: number) => void,
  work: () => Promise<void>,
  wait = (milliseconds: number) => new Promise((resolve) => setTimeout(resolve, milliseconds))
) => {
  console.log('Draining the Lambda writer for protected synchronization');
  try {
    setConcurrency(0);
    await wait((timeout + 5) * 1000);
    await work();
  } finally {
    setConcurrency(1);
  }
};
