import type { GoogleSpreadsheet } from 'google-spreadsheet';
import { deliveryMetric } from '../bot/delivery-metrics';
import { reportRows, reportSources, reportTabs, type ReportTab } from '../bot/report';
import type { ViewingSummary } from '../domain/viewing-stats';
import type { BotDatabase } from './bot-database';

/** Senza, Google interpreterebbe come formula un testo scritto da una persona. */
const asText = { raw: true };
const RETRY_MS = 5 * 60_000;
const tabNames = Object.keys(reportTabs) as ReportTab[];

/** Crea le schede mancanti, già leggibili. Le altre del documento non si toccano mai. */
export const prepareWorksheets = async (doc: GoogleSpreadsheet): Promise<void> => {
  await doc.loadInfo();
  for (const [index, title] of tabNames.entries()) {
    if (doc.sheetsByTitle[title]) {
      continue;
    }
    const headerValues = Object.keys(reportTabs[title]);
    const sheet = await doc.addSheet({
      title,
      index,
      headerValues,
      gridProperties: { frozenRowCount: 1 },
    });
    for (const [column, pixelSize] of Object.values(reportTabs[title]).entries()) {
      const bounds = { startIndex: column, endIndex: column + 1 };
      await sheet.updateDimensionProperties('COLUMNS', { pixelSize }, bounds);
    }
    await sheet.loadCells({ startRowIndex: 0, endRowIndex: 1 });
    headerValues.forEach((_, column) => {
      sheet.getCell(0, column).textFormat = { bold: true };
    });
    await sheet.saveUpdatedCells();
  }
};

/** Al massimo tre chiamate a Google, una sola se non è cambiato nulla. */
const writeTab = async (doc: GoogleSpreadsheet, title: ReportTab, rows: (string | number)[][]) => {
  const sheet = doc.sheetsByTitle[title];
  if (!sheet) {
    throw new Error(`Missing ${title} worksheet`);
  }
  const headers = Object.keys(reportTabs[title]);
  const saved = await sheet.getRows();
  // Una scheda con lo stesso nome ma altre colonne non è del bot: non si cancella.
  if (headers.some((header, index) => sheet.headerValues[index] !== header)) {
    throw new Error(`Unexpected ${title} columns`);
  }
  const expected = rows.map((row) => row.map(String));
  const found = saved.map((row) => headers.map((header) => String(row.get(header) ?? '')));
  if (JSON.stringify(found) === JSON.stringify(expected)) {
    return;
  }
  await sheet.clearRows();
  if (rows.length) {
    await sheet.addRows(rows, asText);
  }
};

/**
 * Report su Google Sheets per chi gestisce il bot, riscritto dal database e mai riletto. Ogni
 * passaggio corregge da solo errori precedenti e modifiche a mano. Un problema di Google non arriva
 * mai all'utente.
 */
export class SheetReport {
  private pending = false;
  private retryAt = 0;

  constructor(
    private readonly source: BotDatabase,
    private readonly sheets: () => GoogleSpreadsheet | Promise<GoogleSpreadsheet>,
    private readonly viewing: () => ViewingSummary | undefined = () => undefined,
    private readonly now = Date.now
  ) {}

  /** Dopo ogni aggiornamento scrive solo se è cambiato qualcosa che nel report si vede. */
  async copyChanges(): Promise<void> {
    this.pending =
      this.source.takeChanged().some((name) => reportSources.includes(name)) || this.pending;
    if (this.pending && this.now() >= this.retryAt) {
      await this.copyAll();
    }
  }

  /** Ogni 30 minuti ricontrolla tutto; restituisce false se Google non ha accettato il report. */
  async copyAll(): Promise<boolean> {
    this.source.takeChanged();
    this.pending = true;
    try {
      const doc = await this.sheets();
      await doc.loadInfo();
      const rows = await reportRows(this.source, this.viewing(), this.now());
      for (const title of tabNames) {
        await writeTab(doc, title, rows[title]);
      }
      this.pending = false;
    } catch {
      // Gli errori di Google possono contenere dati delle richieste: solo la metrica va nei log.
      this.retryAt = this.now() + RETRY_MS;
      deliveryMetric('ReportError');
    }
    return !this.pending;
  }
}
