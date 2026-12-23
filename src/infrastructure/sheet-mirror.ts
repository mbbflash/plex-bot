import type { GoogleSpreadsheet, GoogleSpreadsheetWorksheet } from 'google-spreadsheet';
import { deliveryMetric } from '../bot/delivery-metrics';
import { tableNames, type DynamoDocument, type StoredRow } from './dynamo-document';
import type { TableName } from './table-document';

const RETRY_MS = 5 * 60_000;
/** Google accetta 60 scritture al minuto: il resto passa al giro successivo. */
const MAX_WRITES = 40;
// I nomi arrivano da sconosciuti: raw impedisce a Sheets di eseguirli come formule.
const raw = { raw: true };

const copyTable = async (
  sheet: GoogleSpreadsheetWorksheet,
  rows: StoredRow[]
): Promise<boolean> => {
  await sheet.loadHeaderRow();
  const headers = sheet.headerValues;
  const cells = ({ data }: StoredRow) =>
    Object.fromEntries(headers.map((header) => [header, data[header] ?? '']));
  const copied = await sheet.getRows();
  let writes = 0;
  for (const [index, row] of copied.slice(0, rows.length).entries()) {
    const expected = cells(rows[index]);
    if (headers.every((header) => String(row.get(header) ?? '') === expected[header])) {
      continue;
    }
    if (writes === MAX_WRITES) {
      return false;
    }
    row.assign(expected);
    await row.save(raw);
    writes += 1;
  }
  if (rows.length > copied.length) {
    await sheet.addRows(rows.slice(copied.length).map(cells), raw);
  }
  // Dal fondo, così gli indici delle righe ancora da togliere non si spostano.
  for (const row of copied.slice(rows.length).toReversed()) {
    if (writes === MAX_WRITES) {
      return false;
    }
    await row.delete();
    writes += 1;
  }
  return true;
};

/**
 * Tiene su Google Sheets una copia in sola lettura di DynamoDB. La riga N del foglio è sempre la
 * riga N della tabella, quindi ogni passaggio corregge da solo errori precedenti e modifiche a mano.
 * Un problema di Google non arriva mai all'utente.
 */
export class SheetMirror {
  private readonly pending = new Set<TableName>();
  private retryAt = 0;

  constructor(
    private readonly source: DynamoDocument,
    private readonly sheets: () => GoogleSpreadsheet,
    private readonly now = Date.now
  ) {}

  /** Dopo ogni aggiornamento copia solo le tabelle appena scritte. */
  async copyChanges(): Promise<void> {
    this.source.takeChanged().forEach((name) => this.pending.add(name));
    if (this.pending.size && this.now() >= this.retryAt) {
      await this.copyPending();
    }
  }

  /** Ogni 30 minuti ricontrolla tutto; restituisce false se resta qualcosa da copiare. */
  async copyAll(): Promise<boolean> {
    this.source.takeChanged();
    tableNames.forEach((name) => this.pending.add(name));
    return this.copyPending();
  }

  private async copyPending(): Promise<boolean> {
    try {
      const doc = this.sheets();
      await doc.loadInfo();
      for (const name of this.pending) {
        const sheet = name === 'requests' ? doc.sheetsById[0] : doc.sheetsByTitle[name];
        if (!sheet) {
          throw new Error(`Missing ${name} worksheet`);
        }
        if (await copyTable(sheet, await this.source.read(name))) {
          this.pending.delete(name);
        }
      }
    } catch {
      // Gli errori di Google possono contenere dati delle richieste: solo la metrica va nei log.
      this.retryAt = this.now() + RETRY_MS;
      deliveryMetric('MirrorError');
    }
    return this.pending.size === 0;
  }
}
