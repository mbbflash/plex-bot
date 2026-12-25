import { readFileSync } from 'node:fs';
import { parse } from 'dotenv';
import { signedInAccount, tailWorker } from './cloudflare-cli';
import { cpuReport, createEventReader, measureOf, type Measure } from './cpu-report';
import { stackName, stagingConfig } from './staging-config';
import { reportFailure } from './staging-telegram';

/** Mostra la CPU reale di ogni operazione mentre si usa il bot; Ctrl+C stampa il riepilogo. */
const main = async () => {
  const { accountId } = stagingConfig(parse(readFileSync('.env.staging', 'utf8')), 'cloudflare');
  signedInAccount(accountId);
  const measures: Measure[] = [];
  const read = createEventReader((event) => {
    const measure = measureOf(event);
    measures.push(measure);
    const cold = measure.cold ? ' (a freddo)' : '';
    const outcome = measure.outcome === 'ok' ? '' : ` ${measure.outcome}`;
    console.log(`${measure.cpu} ms  ${measure.operation}${cold}${outcome}`);
  });
  // Ctrl+C arriva anche a wrangler: qui si aspetta solo che finisca, poi si stampa il riepilogo.
  process.on('SIGINT', () => {});
  const tail = tailWorker(accountId, stackName);
  tail.stdout.setEncoding('utf8').on('data', read);
  console.log('Now use the staging bot on Telegram. Press Ctrl+C for the summary.');
  await new Promise((resolve) => {
    tail.on('close', resolve);
  });
  console.table(cpuReport(measures));
};

main().catch(reportFailure);
