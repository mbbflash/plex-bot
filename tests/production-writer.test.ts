import { withDrainedWriter } from '../scripts/production-writer';

it('waits for in-flight work before synchronization and restores the single writer', async () => {
  const events: string[] = [];
  const setConcurrency = jest.fn((value: number) => {
    events.push(`concurrency:${value}`);
  });
  const wait = jest.fn(async () => {
    events.push('drained');
  });
  await withDrainedWriter(
    12,
    setConcurrency,
    async () => {
      events.push('publish');
    },
    wait
  );
  expect(events).toEqual(['concurrency:0', 'drained', 'publish', 'concurrency:1']);
  expect(wait).toHaveBeenCalledWith(17000);
});

it('restores concurrency even when protected synchronization fails', async () => {
  const setConcurrency = jest.fn();
  await expect(
    withDrainedWriter(
      12,
      setConcurrency,
      async () => {
        throw new Error('Telegram unavailable');
      },
      async () => {}
    )
  ).rejects.toThrow();
  expect(setConcurrency.mock.calls).toEqual([[0], [1]]);
});
