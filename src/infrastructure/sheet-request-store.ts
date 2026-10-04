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
import { requestActions, validateCell, withRequestAction } from '../domain/request-actions';
import { serializeSheetMutation } from '../domain/serial-queue';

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
    action_ids: optionalString(value.action_ids),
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
  action_id?: string;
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
  addUser(
    request: RequestSelector,
    userId: number | string,
    actionId?: string
  ): Promise<RequestRecord>;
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
      if (request.action_id) {
        return requestActions(optionalString(row.get('action_ids'))).includes(request.action_id);
      }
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
    return serializeSheetMutation(async () => {
      if (!request.request_id) {
        throw new Error('Stable request identity required');
      }
      requestActions(request.action_ids);
      validateCell(request.users);
      const sheet = await this.loadSheet();
      const rows = await sheet.getRows<RequestRecord>();
      const existing = this.findRow(rows, { request_id: request.request_id });
      if (existing) {
        this.validateSavedInstance(existing, request);
        return;
      }
      for (const actionId of requestActions(request.action_ids)) {
        if (this.findRow(rows, { action_id: actionId })) {
          throw new Error('Request action already persisted');
        }
      }
      if (!isClosed(request) && this.findRow(rows, { id: request.id, season: request.season })) {
        throw new Error('Open request already exists');
      }
      try {
        await sheet.addRow({ ...request });
      } catch (error) {
        const saved = this.findRow(await this.loadRows(), { request_id: request.request_id });
        if (!saved) {
          throw error;
        }
        this.validateSavedInstance(saved, request);
      }
    });
  }

  private validateSavedInstance(
    row: GoogleSpreadsheetRow<RequestRecord>,
    request: RequestRecord
  ): void {
    if (
      !this.matchesId(row, request.id) ||
      !sameSeason(row.get('season'), request.season) ||
      String(row.get('timestamp')) !== request.timestamp ||
      requesterIds(request.users).some(
        (user) => !requesterIds(String(row.get('users'))).includes(user)
      ) ||
      requestActions(request.action_ids).some(
        (action) => !requestActions(optionalString(row.get('action_ids'))).includes(action)
      )
    ) {
      throw new Error('Persisted request does not match attempted write');
    }
  }

  async updateRequest(request: RequestSelector, update: Partial<RequestRecord>): Promise<void> {
    return serializeSheetMutation(() => this.applyUpdate(request, update));
  }

  private async applyUpdate(
    request: RequestSelector,
    update: Partial<RequestRecord>
  ): Promise<void> {
    const rows = await this.loadRows();
    if (!request.request_id && !request.timestamp && !(request.chat_id && request.msg_id)) {
      throw new Error('Stable request identity required');
    }
    const row = this.findRow(rows, request);
    if (row) {
      if (
        isClosed({ status: row.get('status') }) &&
        (update.users !== undefined ||
          (update.status !== undefined && update.status !== row.get('status')))
      ) {
        throw new Error('Request instance is closed');
      }
      if (update.users !== undefined) {
        validateCell(update.users);
      }
      if (update.action_ids !== undefined) {
        requestActions(update.action_ids);
        if (
          requestActions(optionalString(row.get('action_ids'))).some(
            (id) => !requestActions(update.action_ids).includes(id)
          )
        ) {
          throw new Error('Request action history is immutable');
        }
      }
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
    return serializeSheetMutation(() => this.applyMetadata(request, update));
  }

  private async applyMetadata(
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

  async addUser(
    request: RequestSelector,
    userId: number | string,
    actionId?: string
  ): Promise<RequestRecord> {
    return serializeSheetMutation(async () => {
      const rows = await this.loadRows();
      const row = this.findRow(rows, request);
      if (!row || isClosed({ status: row.get('status') })) {
        throw new Error('Request instance is closed or missing');
      }
      if (actionId) {
        const prior = this.findRow(rows, { action_id: actionId });
        if (prior && prior !== row) {
          throw new Error('Request action already persisted');
        }
      }
      const users = [...new Set([...requesterIds(String(row.get('users'))), String(userId)])].join(
        '&'
      );
      row.assign({
        users: validateCell(users),
        action_ids: withRequestAction(optionalString(row.get('action_ids')), actionId),
      });
      await row.save();
      return toRequestRecord(row.toObject() as Record<string, unknown>);
    });
  }
}
