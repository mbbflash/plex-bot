import { readFileSync, writeFileSync } from 'node:fs';
import { contextSnapshot, planContextMaintenance } from '../src/domain/context-maintenance';

const [input, output] = process.argv.slice(2);
if (!input) {
  throw new Error('Usage: plan-context-maintenance.ts exported-contexts.json [plan.json]');
}
const plan = planContextMaintenance(
  contextSnapshot(JSON.parse(readFileSync(input, 'utf8'))),
  Date.now()
);
console.log(
  JSON.stringify({
    sourceHash: plan.sourceHash,
    tables: plan.tables.map((table) => ({
      table: table.table,
      archive: table.archive.length,
      retain: table.retain.length,
      protected: table.retain.filter((item) => item.reason.startsWith('protect-')).length,
    })),
  })
);
if (output) {
  writeFileSync(output, JSON.stringify(plan, null, 2) + '\n', { flag: 'wx' });
}
