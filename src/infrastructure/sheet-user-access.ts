import type { GoogleSpreadsheet, GoogleSpreadsheetRow } from 'google-spreadsheet';
import { requesterIds } from '../domain/request';
import {
  accessStatus,
  isTelegramUserId,
  type AccessUser,
  type AccessUserChanges,
  type UserAccessStore,
} from '../domain/user-access';
import { createDocument } from './google-document';
import { mutateSheets } from './sheet-read-scope';
import { requireSheetHeaders } from './sheet-season-contexts';
import { listTvState } from './sheet-tv-state';

export const userAccessHeaders = [
  'user_id',
  'username',
  'name',
  'status',
  'requested_at',
  'decided_at',
  'decided_by',
  'card_message_id',
];
const CACHE_MS = 30_000;
// Nomi e username arrivano da sconosciuti: raw impedisce a Sheets di eseguirli come formule.
const raw = { raw: true };

const toRow = (user: AccessUser) => ({
  user_id: user.id,
  username: user.username ?? '',
  name: user.name ?? '',
  status: user.status,
  requested_at: user.requestedAt,
  decided_at: user.decidedAt ?? '',
  decided_by: user.decidedBy ?? '',
  card_message_id: user.cardMessageId === undefined ? '' : String(user.cardMessageId),
});

const rowId = (row: Pick<GoogleSpreadsheetRow, 'get'>) => String(row.get('user_id') ?? '').trim();

const fromRow = (row: Pick<GoogleSpreadsheetRow, 'get'>): AccessUser => {
  const cell = (key: string) => String(row.get(key) ?? '').trim() || undefined;
  const card = Number(cell('card_message_id'));
  return {
    id: rowId(row),
    username: cell('username'),
    name: cell('name'),
    status: accessStatus(cell('status')),
    requestedAt: cell('requested_at') ?? '',
    decidedAt: cell('decided_at'),
    decidedBy: cell('decided_by'),
    cardMessageId: Number.isSafeInteger(card) && card > 0 ? card : undefined,
  };
};

const accessSheet = async (doc: GoogleSpreadsheet) => {
  if (!doc.sheetsByTitle?.bot_users) {
    await doc.loadInfo();
  }
  const sheet = doc.sheetsByTitle.bot_users;
  if (!sheet) {
    throw new Error('Prepare bot_users before release');
  }
  await sheet.loadHeaderRow();
  requireSheetHeaders(sheet, userAccessHeaders);
  return sheet;
};

export class SheetUserAccessStore implements UserAccessStore {
  private cached?: { users: Map<string, AccessUser>; expiresAt: number };

  constructor(
    private readonly doc = createDocument(),
    private readonly now = Date.now
  ) {}

  /** Cache breve: chi insiste senza accesso non deve consumare la quota di Google Sheets. */
  private async users(): Promise<Map<string, AccessUser>> {
    if (!this.cached || this.cached.expiresAt <= this.now()) {
      const users = new Map<string, AccessUser>();
      for (const row of await (await accessSheet(this.doc)).getRows()) {
        const user = fromRow(row);
        if (isTelegramUserId(user.id) && !users.has(user.id)) {
          users.set(user.id, user);
        }
      }
      this.cached = { users, expiresAt: this.now() + CACHE_MS };
    }
    return this.cached.users;
  }

  private mutate<Value>(work: () => Promise<Value>): Promise<Value> {
    return mutateSheets(this.doc, async () => {
      try {
        return await work();
      } finally {
        this.cached = undefined;
      }
    });
  }

  async list(): Promise<AccessUser[]> {
    return [...(await this.users()).values()];
  }

  async get(id: string): Promise<AccessUser | undefined> {
    return (await this.users()).get(id);
  }

  async add(user: AccessUser): Promise<AccessUser> {
    return this.mutate(async () => {
      const sheet = await accessSheet(this.doc);
      const saved = (await sheet.getRows()).find((row) => rowId(row) === user.id);
      if (saved) {
        return fromRow(saved);
      }
      await sheet.addRow(toRow(user), raw);
      return user;
    });
  }

  /** Rilegge sempre la riga: una modifica del profilo non può annullare un'esclusione recente. */
  async update(id: string, changes: AccessUserChanges): Promise<AccessUser> {
    return this.mutate(async () => {
      const rows = await (await accessSheet(this.doc)).getRows();
      const row = rows.find((item) => rowId(item) === id);
      if (!row) {
        throw new Error('Access user not found');
      }
      const user = { ...fromRow(row), ...changes };
      row.assign(toRow(user));
      await row.save(raw);
      return user;
    });
  }
}

/** Chi compare in richieste, stagioni seguite o segnalazioni usa già il bot. */
const historicalUsers = async (doc: GoogleSpreadsheet) => {
  const known = new Map<string, string | undefined>();
  let skipped = 0;
  const remember = (id: string, username?: string) => {
    if (isTelegramUserId(id)) {
      known.set(id, username ?? known.get(id));
    } else {
      skipped += 1;
    }
  };
  for (const row of await doc.sheetsById[0].getRows()) {
    const creator = String(row.get('madeby') ?? '');
    // Il primo ID è di chi ha creato la richiesta, l'unico di cui è salvato lo username.
    requesterIds(String(row.get('users') ?? '')).forEach((id, index) =>
      remember(id.trim(), index === 0 && /^\w{4,32}$/.test(creator) ? creator : undefined)
    );
  }
  for (const table of ['series_follows', 'content_issues'] as const) {
    for (const state of doc.sheetsByTitle[table] ? await listTvState(doc, table) : []) {
      if (state.kind === 'follow') {
        remember(state.user);
      } else if (state.kind === 'issue') {
        state.users.forEach(({ user }) => remember(user));
      }
    }
  }
  return { known, skipped };
};

/** Crea il foglio e approva chi usa già il bot. Chi ha già una riga, anche esclusa, non cambia. */
export const prepareUserAccess = async (doc: GoogleSpreadsheet): Promise<void> => {
  await doc.loadInfo();
  if (!doc.sheetsByTitle.bot_users) {
    await doc.addSheet({ title: 'bot_users', headerValues: userAccessHeaders });
  }
  const sheet = await accessSheet(doc);
  const present = new Set((await sheet.getRows()).map(rowId));
  const { known, skipped } = await historicalUsers(doc);
  const now = new Date().toISOString();
  const additions = [...known]
    .filter(([id]) => !present.has(id))
    .map(([id, username]) =>
      toRow({
        id,
        username,
        status: 'approved',
        requestedAt: now,
        decidedAt: now,
        decidedBy: 'storico richieste',
      })
    );
  if (additions.length) {
    await sheet.addRows(additions, raw);
  }
  console.log(
    JSON.stringify({ accessPrepared: true, approvedFromHistory: additions.length, skipped })
  );
};

export const verifyUserAccess = async (doc: GoogleSpreadsheet): Promise<void> => {
  await accessSheet(doc);
  console.log(JSON.stringify({ accessSheetVerified: true }));
};
