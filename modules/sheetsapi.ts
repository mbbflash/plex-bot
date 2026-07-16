/**
 * Read the docs:
 * https://theoephraim.github.io/node-google-spreadsheet/#/
 */
import {
  GoogleSpreadsheet,
  GoogleSpreadsheetRow,
  GoogleSpreadsheetWorksheet,
} from 'google-spreadsheet';
import { JWT } from 'google-auth-library';
import { isClosed, RequestRecord } from './helpers';
import serviceAccount from '../product-dealer-bot-84bd072ff700.json';

const SPREADSHEET_ID = '1Qxqong-pnXrPPRUTyIKKrdt7joK5JRaP3oqFobGaKLQ';

export class Sheet {
  private readonly doc: GoogleSpreadsheet;

  constructor() {
    const auth = new JWT({
      email: serviceAccount.client_email,
      key: serviceAccount.private_key,
      scopes: ['https://www.googleapis.com/auth/spreadsheets'],
    });
    this.doc = new GoogleSpreadsheet(SPREADSHEET_ID, auth);
  }

  async loadSheet(): Promise<GoogleSpreadsheetWorksheet> {
    await this.doc.loadInfo();
    return this.doc.sheetsById[0];
  }

  private async loadRows(): Promise<GoogleSpreadsheetRow<RequestRecord>[]> {
    const sheet = await this.loadSheet();
    return sheet.getRows<RequestRecord>();
  }

  /**
   * Check if the requested item was
   * already inserted
   */
  async getRow(req: Pick<RequestRecord, 'id'>): Promise<RequestRecord | false> {
    // find the open row for the id and return it.
    // Closed rows (completata/declinata) are historical and ignored,
    // so a request for an already-closed title creates a new row.
    const rows = await this.loadRows();
    const row = rows.find((r) => r.get('id') === req.id && !isClosed({ status: r.get('status') }));
    if (row) {
      return row.toObject() as RequestRecord;
    }
    return false;
  }

  /**
   * Return every row where the given Telegram id appears
   * in the `users` column (values joined with `&`).
   */
  async getRowsByUser(uid: number | string): Promise<RequestRecord[]> {
    const rows = await this.loadRows();
    return rows
      .filter((r) => String(r.get('users')).split('&').includes(String(uid)))
      .map((r) => r.toObject() as RequestRecord);
  }

  /**
   * Insert the requested item in a new row
   */
  async saveRequest(req: RequestRecord): Promise<void> {
    const sheet = await this.loadSheet();
    await sheet.addRow({ ...req });
  }

  /**
   * Delete the item from the database
   */
  async deleteRequest(req: Pick<RequestRecord, 'id'>): Promise<boolean> {
    const rows = await this.loadRows();
    const row = rows.find((r) => r.get('id') === req.id);
    if (!row) {
      return false;
    }
    await row.delete();
    return true;
  }

  /**
   * Update a row
   */
  async updateRequest(
    { id }: Pick<RequestRecord, 'id'>,
    update: Partial<RequestRecord>
  ): Promise<void> {
    const rows = await this.loadRows();
    const row = rows.find((r) => r.get('id') === id && !isClosed({ status: r.get('status') }));
    if (row) {
      row.assign(update);
      await row.save();
    }
  }

  /**
   * Add a user to the requesting users list
   */
  async addUser({ id }: Pick<RequestRecord, 'id'>, uid: number | string): Promise<void> {
    const rows = await this.loadRows();
    const row = rows.find((r) => r.get('id') === id);
    if (row) {
      row.set('users', `${row.get('users')}&${uid}`);
      await row.save();
    }
  }
}
