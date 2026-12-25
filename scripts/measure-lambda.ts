import { readFileSync } from 'node:fs';
import { parse } from 'dotenv';
import { aws, useRegion } from './aws-cli';
import { lambdaMeasures, lambdaReport } from './lambda-report';
import { stackName, stagingConfig } from './staging-config';
import { reportFailure } from './staging-telegram';

/** Riepilogo delle ultime ore, 1 se non indicate: `npm run measure:lambda -- 3`. */
const main = () => {
  useRegion(stagingConfig(parse(readFileSync('.env.staging', 'utf8'))).region);
  const hours = Number(process.argv[2]) || 1;
  const { events } = aws<{ events: { message: string }[] }>(
    'logs',
    'filter-log-events',
    '--log-group-name',
    `/aws/lambda/${stackName}-bot`,
    '--start-time',
    String(Date.now() - hours * 3_600_000),
    '--filter-pattern',
    '?REPORT ?operation ?"Invoke Error"'
  );
  console.table(lambdaReport(lambdaMeasures(events.map(({ message }) => message))));
};

try {
  main();
} catch (error) {
  reportFailure(error);
}
