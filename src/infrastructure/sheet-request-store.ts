import {
  GoogleSpreadsheet,
  GoogleSpreadsheetRow,
  GoogleSpreadsheetWorksheet,
} from 'google-spreadsheet';
import { JWT } from 'google-auth-library';
import environmentConfig from '../config/environment';
import { isClosed, RequestRecord } from '../domain/request';

const SPREADSHEET_ID = '1Qxqong-pnXrPPRUTyIKKrdt7joK5JRaP3oqFobGaKLQ';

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
  getRow(request: Pick<RequestRecord, 'id'>): Promise<RequestRecord | false>;
  getRowsByUser(userId: number | string): Promise<RequestRecord[]>;
  saveRequest(request: RequestRecord): Promise<void>;
  updateRequest(request: Pick<RequestRecord, 'id'>, update: Partial<RequestRecord>): Promise<void>;
  addUser(request: Pick<RequestRecord, 'id'>, userId: number | string): Promise<void>;
}

export class SheetRequestStore implements RequestStore {
  constructor(private readonly doc = createDocument()) {}

  async loadSheet(): Promise<GoogleSpreadsheetWorksheet> {
    await this.doc.loadInfo();
    return this.doc.sheetsById[0];
  }

  private async loadRows(): Promise<GoogleSpreadsheetRow<RequestRecord>[]> {
    const sheet = await this.loadSheet();
    return sheet.getRows<RequestRecord>();
  }

  async getRow(request: Pick<RequestRecord, 'id'>): Promise<RequestRecord | false> {
    const rows = await this.loadRows();
    const row = rows.find(
      (candidate) =>
        candidate.get('id') === request.id && !isClosed({ status: candidate.get('status') })
    );
    return row ? (row.toObject() as RequestRecord) : false;
  }

  async getRowsByUser(userId: number | string): Promise<RequestRecord[]> {
    const rows = await this.loadRows();
    return rows
      .filter((row) => String(row.get('users')).split('&').includes(String(userId)))
      .map((row) => row.toObject() as RequestRecord);
  }

  async saveRequest(request: RequestRecord): Promise<void> {
    const sheet = await this.loadSheet();
    await sheet.addRow({ ...request });
  }

  async updateRequest(
    { id }: Pick<RequestRecord, 'id'>,
    update: Partial<RequestRecord>
  ): Promise<void> {
    const rows = await this.loadRows();
    const row = rows.find(
      (candidate) => candidate.get('id') === id && !isClosed({ status: candidate.get('status') })
    );
    if (row) {
      row.assign(update);
      await row.save();
    }
  }

  async addUser({ id }: Pick<RequestRecord, 'id'>, userId: number | string): Promise<void> {
    const rows = await this.loadRows();
    const row = rows.find(
      (candidate) => candidate.get('id') === id && !isClosed({ status: candidate.get('status') })
    );
    if (row) {
      row.set('users', `${row.get('users')}&${userId}`);
      await row.save();
    }
  }
}
