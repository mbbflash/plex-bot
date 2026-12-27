import { assert } from './checks';
import type { Call } from './database-rehearsal';
import { differences, keepBlocks } from './database-source';
import type { SavedTables } from '../src/cloudflare/maintenance';

/** Il database deve essere pronto e identico al foglio di partenza, letto adesso. */
export const checkData = async (call: Call, source?: SavedTables) => {
  const { jurisdiction, asleep, rows, tables } = await call({ action: 'export' });
  assert(jurisdiction === 'eu', 'Cloudflare does not confirm that the data is in the EU');
  assert(asleep, 'The published bot is not waiting; publish it again before moving the webhook');
  assert(tables, 'The bot did not return its data');
  if (source) {
    const different = differences(keepBlocks(source, tables).tables, tables);
    assert(
      !different.length,
      `The previous bot changed ${different.join(', ')} after the import; stop it, then import again`
    );
  }
  return { rows, comparedWithSpreadsheet: Boolean(source) };
};
