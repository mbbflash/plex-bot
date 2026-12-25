import { readFileSync, writeFileSync } from 'node:fs';
import { planRequestIdBackfill } from '../src/domain/request-id-backfill';

// Usage: tsx scripts/backfill-request-ids.ts snapshot.backup.json [output.backup.json]
// Senza output: dry-run. La CLI non modifica mai Google Sheets.
const [input, output] = process.argv.slice(2);
if (!input) {
  throw new Error('Usage: backfill-request-ids.ts snapshot.backup.json [output.backup.json]');
}
// Solo questa estensione è ignorata da Git: i dati contengono ID e nomi degli utenti.
if (output && !output.endsWith('.backup.json')) {
  throw new Error('The output name must end with .backup.json');
}
const parsed: unknown = JSON.parse(readFileSync(input, 'utf8'));
if (
  !Array.isArray(parsed) ||
  parsed.some((row) => !row || typeof row !== 'object' || Array.isArray(row))
) {
  throw new Error('Expected an array of exported Sheet rows');
}
const plan = planRequestIdBackfill(parsed);
console.log(
  JSON.stringify({
    rows: plan.rows.length,
    collisions: plan.collisions,
    missingReferences: plan.missingReferences,
  })
);
if (plan.collisions.length > 0) {
  process.exitCode = 1;
} else if (output) {
  writeFileSync(output, JSON.stringify(plan.rows, null, 2) + '\n', {
    flag: 'wx',
    mode: 0o600,
  });
}
