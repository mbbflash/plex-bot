import { assert } from './aws-cli';
import { readBackup } from './backup-keys';
import { reportFailure } from './staging-telegram';

/** Prova che un backup scaricato si apra, senza toccare il bot e senza mostrare i dati. */
const main = async ([file, keyFile]: string[]) => {
  assert(file && keyFile, 'Use: npm run backup:check -- NAME.backup.enc.json NAME.backup-key.pem');
  const { createdAt, tables } = await readBackup(file, keyFile);
  const rows = Object.entries(tables).map(([name, items]) => [name, items.length]);
  console.log(JSON.stringify({ createdAt, rows: Object.fromEntries(rows) }, null, 2));
};

main(process.argv.slice(2)).catch(reportFailure);
