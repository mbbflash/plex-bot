import { readFileSync } from 'node:fs';
import { requestConsistencyReport } from '../src/domain/request-consistency-report';

const input = process.argv[2];
if (!input) {
  throw new Error('Usage: check-request-consistency.ts snapshot.json');
}
const rows: unknown = JSON.parse(readFileSync(input, 'utf8'));
if (
  !Array.isArray(rows) ||
  rows.some((row) => !row || typeof row !== 'object' || Array.isArray(row))
) {
  throw new Error('Expected an array of exported Sheet rows');
}
const report = requestConsistencyReport(rows);
console.log(JSON.stringify(report));
if (report.invalidRows.length || report.collisions.length) {
  process.exitCode = 1;
}
