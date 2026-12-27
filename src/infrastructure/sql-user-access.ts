import type { BotDatabase } from './bot-database';
import type { TableRow } from './stored-tables';
import { requesterIds } from '../domain/request';
import {
  accessStatus,
  isTelegramUserId,
  type AccessUser,
  type AccessUserChanges,
  type UserAccessStore,
} from '../domain/user-access';
import { serializeMutation } from '../domain/serial-queue';
import { listTvState } from './sql-tv-state';

const CACHE_MS = 30_000;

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

const rowId = (row: Pick<TableRow, 'get'>) => String(row.get('user_id') ?? '').trim();

const fromRow = (row: Pick<TableRow, 'get'>): AccessUser => {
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

export class SqlUserAccessStore implements UserAccessStore {
  private cached?: { users: Map<string, AccessUser>; expiresAt: number };

  constructor(
    private readonly database: BotDatabase,
    private readonly now = Date.now
  ) {}

  /** Cache breve: chi insiste senza accesso non deve far rileggere ogni volta tutte le righe. */
  private async users(): Promise<Map<string, AccessUser>> {
    if (!this.cached || this.cached.expiresAt <= this.now()) {
      const users = new Map<string, AccessUser>();
      for (const row of await this.database.table('bot_users').getRows()) {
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
    return serializeMutation(async () => {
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
      const table = this.database.table('bot_users');
      const saved = (await table.getRows()).find((row) => rowId(row) === user.id);
      if (saved) {
        return fromRow(saved);
      }
      await table.addRow(toRow(user));
      return user;
    });
  }

  /** Rilegge sempre la riga: una modifica del profilo non può annullare un'esclusione recente. */
  async update(id: string, changes: AccessUserChanges): Promise<AccessUser> {
    return this.mutate(async () => {
      const rows = await this.database.table('bot_users').getRows();
      const row = rows.find((item) => rowId(item) === id);
      if (!row) {
        throw new Error('Access user not found');
      }
      const user = { ...fromRow(row), ...changes };
      row.assign(toRow(user));
      await row.save();
      return user;
    });
  }
}

/** Chi compare in richieste, stagioni seguite o segnalazioni usa già il bot. */
const historicalUsers = async (database: BotDatabase) => {
  const known = new Map<string, string | undefined>();
  let skipped = 0;
  const remember = (id: string, username?: string) => {
    if (isTelegramUserId(id)) {
      known.set(id, username ?? known.get(id));
    } else {
      skipped += 1;
    }
  };
  for (const row of await database.table('requests').getRows()) {
    const creator = String(row.get('madeby') ?? '');
    // Il primo ID è di chi ha creato la richiesta, l'unico di cui è salvato lo username.
    requesterIds(String(row.get('users') ?? '')).forEach((id, index) =>
      remember(id.trim(), index === 0 && /^\w{4,32}$/.test(creator) ? creator : undefined)
    );
  }
  for (const table of ['series_follows', 'content_issues'] as const) {
    for (const state of await listTvState(database, table)) {
      if (state.kind === 'follow') {
        remember(state.user);
      } else if (state.kind === 'issue') {
        state.users.forEach(({ user }) => remember(user));
      }
    }
  }
  return { known, skipped };
};

/** Approva chi usa già il bot. Chi ha già una riga, anche esclusa, non cambia. */
export const prepareUserAccess = async (database: BotDatabase): Promise<void> => {
  const table = database.table('bot_users');
  const present = new Set((await table.getRows()).map(rowId));
  const { known, skipped } = await historicalUsers(database);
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
    await table.addRows(additions);
  }
  console.log(
    JSON.stringify({ accessPrepared: true, approvedFromHistory: additions.length, skipped })
  );
};
