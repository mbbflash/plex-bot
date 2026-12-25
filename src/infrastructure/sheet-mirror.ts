import type { GoogleSpreadsheet, GoogleSpreadsheetWorksheet } from 'google-spreadsheet';
import { deliveryMetric } from '../bot/delivery-metrics';
import { tableNames, tableSchemas, type StoredDocument, type StoredRow } from './stored-tables';
import { asText, type TableName } from './table-document';

const RETRY_MS = 5 * 60_000;
/**
 * Scritture per giro. Cloudflare Free ammette 50 chiamate esterne per esecuzione e rileggere tutti
 * i fogli ne costa circa 22; Google accetta 60 scritture al minuto. Il resto passa al giro dopo.
 */
const MAX_WRITES = 20;

/** Risponde `false` quando le scritture di questo giro sono finite. */
const writeBudget = () => {
  let left = MAX_WRITES;
  return () => {
    left -= 1;
    return left >= 0;
  };
};

const copyTable = async (
  name: TableName,
  sheet: GoogleSpreadsheetWorksheet,
  rows: StoredRow[],
  canWrite: () => boolean
): Promise<boolean> => {
  await sheet.loadHeaderRow();
  const headers = sheet.headerValues;
  const cells = ({ data }: StoredRow) =>
    Object.fromEntries(headers.map((header) => [header, data[header] ?? '']));
  // Prima le righe che non esistono più: le altre tornano al loro posto senza essere riscritte.
  const { key } = tableSchemas[name];
  const ids = new Set(rows.map(({ id }) => id));
  const saved = await sheet.getRows();
  const copied = saved.filter((row) => ids.has(String(row.get(key))));
  for (const row of saved.filter((item) => !copied.includes(item)).toReversed()) {
    if (!canWrite()) {
      return false;
    }
    await row.delete();
  }
  for (const [index, row] of copied.slice(0, rows.length).entries()) {
    const expected = cells(rows[index]);
    if (headers.every((header) => String(row.get(header) ?? '') === expected[header])) {
      continue;
    }
    if (!canWrite()) {
      return false;
    }
    row.assign(expected);
    await row.save(asText);
  }
  if (rows.length > copied.length) {
    if (!canWrite()) {
      return false;
    }
    await sheet.addRows(rows.slice(copied.length).map(cells), asText);
  }
  // Dal fondo, così gli indici delle righe ancora da togliere non si spostano.
  for (const row of copied.slice(rows.length).toReversed()) {
    if (!canWrite()) {
      return false;
    }
    await row.delete();
  }
  return true;
};

const worksheet = (
  doc: GoogleSpreadsheet,
  name: TableName
): GoogleSpreadsheetWorksheet | undefined =>
  name === 'requests' ? doc.sheetsById[0] : doc.sheetsByTitle[name];

/** Crea fogli e intestazioni mancanti in un documento nuovo. */
export const prepareWorksheets = async (doc: GoogleSpreadsheet): Promise<void> => {
  await doc.loadInfo();
  for (const name of tableNames) {
    const { headers } = tableSchemas[name];
    const sheet = worksheet(doc, name);
    if (!sheet) {
      await doc.addSheet({ title: name, headerValues: headers });
      continue;
    }
    try {
      await sheet.loadHeaderRow();
    } catch (error) {
      // Solo la prima riga vuota va riempita; un errore di rete non deve riscriverla.
      if (!String(error).includes('No values in the header row')) {
        throw error;
      }
      await sheet.setHeaderRow(headers);
    }
  }
};

/**
 * Tiene su Google Sheets una copia in sola lettura del database. La riga N del foglio è sempre la
 * riga N della tabella, quindi ogni passaggio corregge da solo errori precedenti e modifiche a mano.
 * Un problema di Google non arriva mai all'utente.
 */
export class SheetMirror {
  private readonly pending = new Set<TableName>();
  private retryAt = 0;
  private ownsSheets = false;

  constructor(
    private readonly source: StoredDocument,
    private readonly sheets: () => GoogleSpreadsheet | Promise<GoogleSpreadsheet>,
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

  /** Resta qualcosa da copiare e Google risponde: conviene proseguire subito. */
  unfinished(): boolean {
    return this.pending.size > 0 && this.now() >= this.retryAt;
  }

  /** Prepara un documento nuovo e controlla che non sia quello di un altro bot. */
  async prepare(): Promise<void> {
    const doc = await this.sheets();
    await prepareWorksheets(doc);
    await this.assertOwnership(doc);
  }

  /**
   * La copia cancella le righe in più: collegata per errore al foglio di un altro bot, ne
   * svuoterebbe i dati. Se il foglio ha richieste e nessuna è in questo database, ci si ferma.
   */
  private async assertOwnership(doc: GoogleSpreadsheet): Promise<void> {
    if (this.ownsSheets) {
      return;
    }
    const copied = (await doc.sheetsById[0].getRows()).map((row) => String(row.get('request_id')));
    const known = new Set((await this.source.read('requests')).map((row) => row.id));
    if (copied.length && !copied.some((id) => known.has(id))) {
      throw new Error('The spreadsheet belongs to another database');
    }
    this.ownsSheets = true;
  }

  private async copyPending(): Promise<boolean> {
    try {
      const doc = await this.sheets();
      await doc.loadInfo();
      await this.assertOwnership(doc);
      const canWrite = writeBudget();
      for (const name of this.pending) {
        const sheet = worksheet(doc, name);
        if (!sheet) {
          throw new Error(`Missing ${name} worksheet`);
        }
        if (await copyTable(name, sheet, await this.source.read(name), canWrite)) {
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
