import {
  GoogleSpreadsheet,
  GoogleSpreadsheetRow,
  GoogleSpreadsheetWorksheet,
} from 'google-spreadsheet';
import { JWT } from 'google-auth-library';
import environmentConfig from '../config/environment';
import { extractImdbId } from '../domain/imdb-identity';
import {
  isClosed,
  normalizeSeason,
  RequestRecord,
  requesterIds,
  sameSeason,
} from '../domain/request';
import type { RequestMetadataUpdate } from '../domain/request-metadata';

// L'identificativo è infrastrutturale: il dominio non deve sapere dove sono salvati i dati.
const SPREADSHEET_ID = '1Qxqong-pnXrPPRUTyIKKrdt7joK5JRaP3oqFobGaKLQ';

/** Crea il client autenticato soltanto quando viene costruito lo store reale. */
const optionalString = (value: unknown): string | undefined => {
  if (typeof value !== 'string' && typeof value !== 'number') {
    return undefined;
  }
  const normalized = String(value).trim();
  return normalized || undefined;
};

const requestStatus = (value: unknown): RequestRecord['status'] =>
  value === '' || value === 'attesa' || value === 'completata' || value === 'declinata'
    ? value
    : undefined;

const toRequestRecord = (value: Record<string, unknown>): RequestRecord => {
  const contentType = value.content_type;
  const season = normalizeSeason(value.season);
  return {
    request_id: optionalString(value.request_id),
    id: String(value.id ?? ''),
    ...(season === undefined ? {} : { season }),
    madeby: String(value.madeby ?? ''),
    users: String(value.users ?? ''),
    timestamp: String(value.timestamp ?? ''),
    chat_id: optionalString(value.chat_id),
    msg_id: optionalString(value.msg_id),
    status: requestStatus(value.status),
    title: optionalString(value.title),
    year: optionalString(value.year),
    content_type: contentType === 'movie' || contentType === 'series' ? contentType : undefined,
    metadata_updated_at: optionalString(value.metadata_updated_at),
  };
};
const createDocument = (): GoogleSpreadsheet => {
  const serviceAccount = environmentConfig.googleServiceAccount();
  const auth = new JWT({
    email: serviceAccount.client_email,
    key: serviceAccount.private_key,
    scopes: ['https://www.googleapis.com/auth/spreadsheets'],
  });
  return new GoogleSpreadsheet(SPREADSHEET_ID, auth);
};

export interface RequestSelector {
  id?: string;
  season?: number;
  request_id?: string;
  chat_id?: string;
  msg_id?: string;
  timestamp?: string;
}

export interface RequestStore {
  getRow(request: RequestSelector): Promise<RequestRecord | undefined>;
  getRowsByUser(userId: number | string): Promise<RequestRecord[]>;
  saveRequest(request: RequestRecord): Promise<void>;
  updateRequest(request: RequestSelector, update: Partial<RequestRecord>): Promise<void>;
  updateMetadata(
    request: Pick<RequestRecord, 'id' | 'timestamp' | 'request_id' | 'season'>,
    update: RequestMetadataUpdate
  ): Promise<void>;
  addUser(request: RequestSelector, userId: number | string): Promise<void>;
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

  private matchesId(row: GoogleSpreadsheetRow<RequestRecord>, id: string): boolean {
    const expected = extractImdbId(id);
    const rowId = String(row.get('id') ?? '');
    const candidate = extractImdbId(rowId);
    return expected === undefined ? rowId === id : candidate === expected;
  }

  /** Cerca una riga ancora modificabile, ignorando lo storico chiuso. */
  private findRow(
    rows: GoogleSpreadsheetRow<RequestRecord>[],
    request: RequestSelector
  ): GoogleSpreadsheetRow<RequestRecord> | undefined {
    const matches = rows.filter((row) => {
      if (request.request_id) {
        return row.get('request_id') === request.request_id;
      }
      if (request.chat_id && request.msg_id) {
        return (
          String(row.get('chat_id')) === request.chat_id &&
          String(row.get('msg_id')) === request.msg_id &&
          !isClosed({ status: row.get('status') })
        );
      }
      if (
        !request.id ||
        !this.matchesId(row, request.id) ||
        !sameSeason(row.get('season'), request.season)
      ) {
        return false;
      }
      return request.timestamp
        ? String(row.get('timestamp')) === request.timestamp
        : !isClosed({ status: row.get('status') });
    });
    if (matches.length > 1) {
      throw new Error('Ambiguous request identity');
    }
    return matches[0];
  }

  async getRow(request: RequestSelector): Promise<RequestRecord | undefined> {
    const rows = await this.loadRows();
    const row = this.findRow(rows, request);
    return row ? toRequestRecord(row.toObject() as Record<string, unknown>) : undefined;
  }

  async getRowsByUser(userId: number | string): Promise<RequestRecord[]> {
    const rows = await this.loadRows();
    return rows
      .filter((row) => requesterIds(String(row.get('users'))).includes(String(userId)))
      .map((row) => toRequestRecord(row.toObject() as Record<string, unknown>));
  }

  async saveRequest(request: RequestRecord): Promise<void> {
    const sheet = await this.loadSheet();
    await sheet.addRow({ ...request });
  }

  async updateRequest(request: RequestSelector, update: Partial<RequestRecord>): Promise<void> {
    const rows = await this.loadRows();
    if (!request.request_id && !request.timestamp && !(request.chat_id && request.msg_id)) {
      throw new Error('Stable request identity required');
    }
    const row = this.findRow(rows, request);
    if (row) {
      if (
        row.get('request_id') &&
        update.request_id &&
        row.get('request_id') !== update.request_id
      ) {
        throw new Error('Request identity is immutable');
      }
      row.assign(update);
      await row.save();
      return;
    }
    throw new Error('Request instance not found');
  }

  async updateMetadata(
    request: Pick<RequestRecord, 'id' | 'timestamp' | 'request_id' | 'season'>,
    update: RequestMetadataUpdate
  ): Promise<void> {
    const rows = await this.loadRows();
    const row = this.findRow(
      rows,
      request.request_id ? { request_id: request.request_id } : request
    );
    if (row) {
      row.assign(update);
      await row.save();
    }
  }

  async addUser(request: RequestSelector, userId: number | string): Promise<void> {
    const rows = await this.loadRows();
    const row = this.findRow(rows, request);
    if (row) {
      row.set('users', `${row.get('users')}&${userId}`);
      await row.save();
    }
  }
}
