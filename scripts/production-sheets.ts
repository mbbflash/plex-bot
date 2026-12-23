import type { GoogleSpreadsheet, GoogleSpreadsheetWorksheet } from 'google-spreadsheet';
import type { TableDocument } from '../src/infrastructure/table-document';
import { planRequestIdBackfill } from '../src/domain/request-id-backfill';
import { requestConsistencyReport } from '../src/domain/request-consistency-report';

export const requiredHeaders = [
  'title',
  'year',
  'content_type',
  'metadata_updated_at',
  'request_id',
  'action_ids',
  'delivery_status',
  'delivery_attempts',
  'delivery_next_retry_at',
  'log_kind',
  'log_coverage',
  'log_observed_at',
  'season_intents',
  'episode_goals',
  'episode_events',
  'legacy_verification',
];
export const contextHeaders = ['token', 'chat_id', 'expires_at', 'payload'];

const snapshotRows = async (sheet: GoogleSpreadsheetWorksheet) =>
  (await sheet.getRows()).map((row) => ({ number: row.rowNumber, data: row.toObject() }));

export const validatedPlan = (rows: Record<string, string>[]) => {
  const plan = planRequestIdBackfill(rows);
  const report = requestConsistencyReport(plan.rows);
  console.log(
    JSON.stringify({
      rows: rows.length,
      ...report,
      idCollisions: plan.collisions,
      missingReferences: plan.missingReferences,
    })
  );
  if (plan.collisions.length || report.invalidRows.length || report.collisions.length) {
    throw new Error('Historical requests require explicit reconciliation');
  }
  return plan.rows;
};

const prepareContexts = async (doc: GoogleSpreadsheet) => {
  let contexts = doc.sheetsByTitle.season_contexts;
  if (!contexts) {
    contexts = await doc.addSheet({ title: 'season_contexts', headerValues: contextHeaders });
  }
  await contexts.loadHeaderRow();
  if (contextHeaders.some((header) => !contexts.headerValues.includes(header))) {
    throw new Error('Existing season_contexts has incompatible headers');
  }
};

export const prepareSheets = async (doc: GoogleSpreadsheet) => {
  await doc.loadInfo();
  const sheet = doc.sheetsById[0];
  await sheet.loadHeaderRow();
  const headers = [...sheet.headerValues];
  const snapshot = await snapshotRows(sheet);
  const plan = validatedPlan(snapshot.map((row) => row.data));
  if (
    requiredHeaders.every((header) => headers.includes(header)) &&
    snapshot.every((row) => row.data.request_id) &&
    doc.sheetsByTitle.season_contexts
  ) {
    await verifySheets(doc);
    console.log(JSON.stringify({ prepared: true, migrationAlreadyApplied: true }));
    return;
  }
  const backup = await sheet.duplicate({
    title: `release_backup_${new Date().toISOString().replace(/[:.]/g, '-')}`,
    index: doc.sheetCount,
  });
  console.log(JSON.stringify({ backupSheetId: backup.sheetId }));
  const refreshed = await snapshotRows(sheet);
  await sheet.loadHeaderRow();
  if (
    JSON.stringify(snapshot) !== JSON.stringify(refreshed) ||
    JSON.stringify(headers) !== JSON.stringify(sheet.headerValues)
  ) {
    throw new Error('Worksheet changed during preparation');
  }
  const nextHeaders = [
    ...headers,
    ...requiredHeaders.filter((header) => !headers.includes(header)),
  ];
  if (nextHeaders.length > sheet.columnCount) {
    await sheet.resize({ columnCount: nextHeaders.length, rowCount: sheet.rowCount });
  }
  await sheet.setHeaderRow(nextHeaders);
  if (snapshot.length) {
    const idColumn = nextHeaders.indexOf('request_id');
    await sheet.loadCells({
      startRowIndex: 1,
      endRowIndex: Math.max(...snapshot.map((row) => row.number)),
      startColumnIndex: idColumn,
      endColumnIndex: idColumn + 1,
    });
    snapshot.forEach((row, index) => {
      if (!row.data.request_id) {
        sheet.getCell(row.number - 1, idColumn).value = plan[index].request_id;
      }
    });
    await sheet.saveUpdatedCells();
  }
  const after = await snapshotRows(sheet);
  if (
    after.length !== snapshot.length ||
    after.some(
      (row, index) =>
        row.number !== snapshot[index].number ||
        row.data.request_id !== plan[index].request_id ||
        headers
          .filter((header) => header !== 'request_id')
          .some(
            (header) =>
              String(row.data[header] ?? '') !== String(snapshot[index].data[header] ?? '')
          )
    )
  ) {
    throw new Error('Post-migration historical cells do not match backup');
  }
  validatedPlan(after.map((row) => row.data));
  await prepareContexts(doc);
  console.log(JSON.stringify({ prepared: true, rows: after.length, requestHeaders: nextHeaders }));
};

export const verifySheets = async (doc: TableDocument) => {
  await doc.loadInfo();
  const sheet = doc.sheetsById[0];
  await sheet.loadHeaderRow();
  if (requiredHeaders.some((header) => !sheet.headerValues.includes(header))) {
    throw new Error('Missing request headers');
  }
  const rows = (await sheet.getRows()).map((row) => row.toObject());
  validatedPlan(rows);
  if (rows.some((row) => !row.request_id)) {
    throw new Error('Missing request IDs');
  }
  const contexts = doc.sheetsByTitle.season_contexts;
  if (!contexts) {
    throw new Error('Missing season_contexts');
  }
  await contexts.loadHeaderRow();
  if (contextHeaders.some((header) => !contexts.headerValues.includes(header))) {
    throw new Error('Missing context headers');
  }
  console.log(JSON.stringify({ sheetsVerified: true, rows: rows.length }));
};
