import {
  GoogleSpreadsheet,
  GoogleSpreadsheetRow,
  GoogleSpreadsheetWorksheet,
} from 'google-spreadsheet';
import { JWT } from 'google-auth-library';
import environmentConfig from '../config/environment';
import {
  isClosed,
  normalizeSeason,
  RequestRecord,
  requesterIds,
  sameSeason,
} from '../domain/request';

// L'identificativo è infrastrutturale: il dominio non deve sapere dove sono salvati i dati.
const SPREADSHEET_ID = '1Qxqong-pnXrPPRUTyIKKrdt7joK5JRaP3oqFobGaKLQ';

/** Crea il client autenticato soltanto quando viene costruito lo store reale. */
const createDocument = (): GoogleSpreadsheet => {
  const serviceAccount = environmentConfig.googleServiceAccount();
  const auth = new JWT({
    email: serviceAccount.client_email,
    key: serviceAccount.private_key,
    scopes: ['https://www.googleapis.com/auth/spreadsheets'],
  });
  return new GoogleSpreadsheet(SPREADSHEET_ID, auth);
};

export interface RequestStore {
  getRow(request: Pick<RequestRecord, 'id' | 'season'>): Promise<RequestRecord | undefined>;
  getRowsByUser(userId: number | string): Promise<RequestRecord[]>;
  saveRequest(request: RequestRecord): Promise<void>;
  updateRequest(
    request: Pick<RequestRecord, 'id' | 'season'>,
    update: Partial<RequestRecord>
  ): Promise<void>;
  addUser(request: Pick<RequestRecord, 'id' | 'season'>, userId: number | string): Promise<void>;
}

export class SheetRequestStore implements RequestStore {
  constructor(private readonly doc = createDocument()) {}

  /** Carica il primo foglio, che costituisce l'archivio storico delle richieste. */
  async loadSheet(): Promise<GoogleSpreadsheetWorksheet> {
    await this.doc.loadInfo();
    return this.doc.sheetsById[0];
  }

  private async loadRows(): Promise<GoogleSpreadsheetRow<RequestRecord>[]> {
    const sheet = await this.loadSheet();
    return sheet.getRows<RequestRecord>();
  }

  private toRecord(row: GoogleSpreadsheetRow<RequestRecord>): RequestRecord {
    const raw = row.toObject() as RequestRecord & { season?: unknown };
    const { season: persistedSeason, ...record } = raw;
    const season = normalizeSeason(persistedSeason);
    return { ...record, ...(season === undefined ? {} : { season }) };
  }

  /** Cerca una riga ancora modificabile, ignorando lo storico chiuso. */
  private findOpenRow(
    rows: GoogleSpreadsheetRow<RequestRecord>[],
    request: Pick<RequestRecord, 'id' | 'season'>
  ): GoogleSpreadsheetRow<RequestRecord> | undefined {
    return rows.find(
      (row) =>
        row.get('id') === request.id &&
        sameSeason(row.get('season'), request.season) &&
        !isClosed({ status: row.get('status') })
    );
  }

  async getRow(request: Pick<RequestRecord, 'id' | 'season'>): Promise<RequestRecord | undefined> {
    const rows = await this.loadRows();
    const row = this.findOpenRow(rows, request);
    return row ? this.toRecord(row) : undefined;
  }

  async getRowsByUser(userId: number | string): Promise<RequestRecord[]> {
    const rows = await this.loadRows();
    return rows
      .filter((row) => requesterIds(String(row.get('users'))).includes(String(userId)))
      .map((row) => this.toRecord(row));
  }

  async saveRequest(request: RequestRecord): Promise<void> {
    const sheet = await this.loadSheet();
    await sheet.addRow({ ...request });
  }

  async updateRequest(
    request: Pick<RequestRecord, 'id' | 'season'>,
    update: Partial<RequestRecord>
  ): Promise<void> {
    const rows = await this.loadRows();
    const row = this.findOpenRow(rows, request);
    if (row) {
      row.assign(update);
      await row.save();
    }
  }

  async addUser(
    request: Pick<RequestRecord, 'id' | 'season'>,
    userId: number | string
  ): Promise<void> {
    const rows = await this.loadRows();
    const row = this.findOpenRow(rows, request);
    if (row) {
      row.set('users', `${row.get('users')}&${userId}`);
      await row.save();
    }
  }
}
