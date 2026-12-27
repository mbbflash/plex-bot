import { assert } from './checks';
import { differences } from './database-source';
import type {
  MaintenanceReport,
  MaintenanceRequest,
  SavedTables,
} from '../src/cloudflare/maintenance';
import type { GoogleSpreadsheet } from 'google-spreadsheet';

export type Call = (request: MaintenanceRequest) => Promise<MaintenanceReport>;

export const exported = async (call: Call): Promise<SavedTables> => {
  const { tables } = await call({ action: 'export' });
  assert(tables, 'The bot returned no data');
  return tables;
};

const assertSame = (expected: SavedTables, found: SavedTables, what: string) => {
  const different = [
    ...new Set([...differences(expected, found), ...differences(found, expected)]),
  ];
  assert(!different.length, `${what} differs from the database in ${different.join(', ')}`);
};

/**
 * Prova generale sullo staging: posizione dei dati, report su Sheets, importazione e ripristino.
 * L'importazione toglie una richiesta, così il ripristino deve davvero riportarla indietro.
 */
export const rehearse = async (call: Call, sheets?: GoogleSpreadsheet) => {
  const { jurisdiction } = await call({ action: 'status' });
  assert(jurisdiction === 'eu', 'Cloudflare does not confirm that the data is in the EU');
  const original = await exported(call);
  assert(original.requests.length, 'Send at least one request to the bot first');
  if (sheets) {
    await call({ action: 'copy' });
    await sheets.loadInfo();
    const { length } = (await sheets.sheetsByTitle.Richieste?.getRows()) ?? [];
    assert(length === original.requests.length, 'The Google Sheets report misses some requests');
  }
  const shorter = { ...original, requests: original.requests.slice(0, -1) };
  const { undo } = await call({ action: 'import', tables: shorter, replace: true });
  assert(undo, 'The import returned no point to go back to');
  try {
    assertSame(shorter, await exported(call), 'The imported data');
  } finally {
    await call({ action: 'restore', to: undo });
  }
  assertSame(original, await exported(call), 'The restored data');
  return {
    jurisdiction,
    sheetsReport: sheets ? 'verified' : 'not configured',
    import: 'verified',
    restore: 'verified',
    requests: original.requests.length,
  };
};
