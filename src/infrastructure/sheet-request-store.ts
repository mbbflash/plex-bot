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

export interface RequestStore {
  getRow(request: Pick<RequestRecord, 'id' | 'season'>): Promise<RequestRecord | undefined>;
  getRowsByUser(userId: number | string): Promise<RequestRecord[]>;
  saveRequest(request: RequestRecord): Promise<void>;
  updateRequest(
    request: Pick<RequestRecord, 'id' | 'season'>,
    update: Partial<RequestRecord>
  ): Promise<void>;
  updateMetadata(
    request: Pick<RequestRecord, 'id' | 'timestamp'>,
    update: RequestMetadataUpdate
  ): Promise<void>;
  addUser(request: Pick<RequestRecord, 'id' | 'season'>, userId: number | string): Promise<void>;
  deleteSatisfiedRequest(reference: SatisfiedRequestReference): Promise<boolean>;
}

/** Identifica la riga "già soddisfatta" legata a un messaggio del canale di log. */
export interface SatisfiedRequestReference {
  logMsgId: number | string;
  chatId: number | string;
  imdbId: string;
  userId: number | string;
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
  private findOpenRow(
    rows: GoogleSpreadsheetRow<RequestRecord>[],
    request: Pick<RequestRecord, 'id' | 'season'>
  ): GoogleSpreadsheetRow<RequestRecord> | undefined {
    return rows.find(
      (row) =>
        this.matchesId(row, request.id) &&
        sameSeason(row.get('season'), request.season) &&
        !isClosed({ status: row.get('status') })
    );
  }

  async getRow(request: Pick<RequestRecord, 'id' | 'season'>): Promise<RequestRecord | undefined> {
    const rows = await this.loadRows();
    const row = this.findOpenRow(rows, request);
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

  async updateMetadata(
    { id, timestamp }: Pick<RequestRecord, 'id' | 'timestamp'>,
    update: RequestMetadataUpdate
  ): Promise<void> {
    const rows = await this.loadRows();
    const row = rows.find(
      (candidate) =>
        this.matchesId(candidate, id) && String(candidate.get('timestamp') ?? '') === timestamp
    );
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

  /**
   * Cancella la registrazione "già soddisfatta" ritirata dall'utente. Tutti i vincoli devono
   * coincidere, così un riferimento manipolato non può eliminare altre righe.
   */
  async deleteSatisfiedRequest({
    logMsgId,
    chatId,
    imdbId,
    userId,
  }: SatisfiedRequestReference): Promise<boolean> {
    const rows = await this.loadRows();
    const row = rows.find(
      (candidate) =>
        String(candidate.get('msg_id') ?? '') === String(logMsgId) &&
        String(candidate.get('chat_id') ?? '') === String(chatId) &&
        candidate.get('status') === 'completata' &&
        sameSeason(candidate.get('season'), undefined) &&
        this.matchesId(candidate, imdbId) &&
        requesterIds(String(candidate.get('users') ?? '')).includes(String(userId))
    );
    if (!row) {
      return false;
    }
    await row.delete();
    return true;
  }
}
