import { measured } from '../src/infrastructure/lambda-measure';
import { lambdaMeasures, lambdaReport } from '../scripts/lambda-report';

const line = (id: string, value: object) =>
  `2026-12-25T18:00:00.000Z\t${id}\tINFO\t${JSON.stringify(value)}\n`;
const report = (id: string, duration: number, extra = '') =>
  `REPORT RequestId: ${id}\tDuration: ${duration} ms\tBilled Duration: 9 ms\tMemory Size: 256 MB\tMax Memory Used: 90 MB\t${extra}\n`;

it('joins the operation with the duration measured by AWS', () => {
  const measures = lambdaMeasures([
    line('a-1', { operation: '/start', cold: true, cpu: 300, ms: 80 }),
    report('a-1', 100.4, 'Init Duration: 400 ms\t'),
    line('a-2', { operation: '/start', cold: false, cpu: 5, ms: 40 }),
    report('a-2', 50),
    report('a-3', 2),
    line('a-5', { operation: 'testo', cold: false, cpu: 1, ms: 2 }),
    `2026-12-25T18:00:00.000Z\ta-5\tERROR\tInvoke Error \t{}`,
    report('a-5', 2),
    report('a-4', 60000, 'Status: timeout'),
  ]);
  expect(measures).toHaveLength(4);
  expect(lambdaReport(measures)).toEqual([
    expect.objectContaining({ operazione: '/start', 'CPU massima ms': 5, 'durata massima ms': 50 }),
    expect.objectContaining({
      operazione: '/start, a freddo',
      'CPU massima ms': 300,
      'durata massima ms': 500,
      'memoria MB': 90,
      errori: 0,
    }),
    expect.objectContaining({ operazione: 'interrotta', errori: 1 }),
    expect.objectContaining({ operazione: 'testo', errori: 1 }),
  ]);
});

it('marks only the first execution as cold and measures failures too', async () => {
  const log = jest.spyOn(console, 'log').mockImplementation(() => {});
  await expect(measured('uno', async () => 7)).resolves.toBe(7);
  await expect(measured('due', () => Promise.reject(new Error('no')))).rejects.toThrow('no');
  const lines = log.mock.calls.map(([text]) => JSON.parse(text));
  expect(lines).toEqual([
    { operation: 'uno', cold: true, cpu: expect.any(Number), ms: expect.any(Number) },
    { operation: 'due', cold: false, cpu: expect.any(Number), ms: expect.any(Number) },
  ]);
  log.mockRestore();
});
