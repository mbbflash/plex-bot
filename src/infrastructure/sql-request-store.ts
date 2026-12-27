import type { BotDatabase } from './bot-database';
import type { TableRow } from './stored-tables';
import { serializeMutation } from '../domain/serial-queue';
import { findRequestRow, matchesRequestId } from './sql-request-selector';
import { isClosed, RequestRecord, requesterIds, sameSeason } from '../domain/request';
import type { RequestMetadataUpdate } from '../domain/request-metadata';
import {
  keepsRequestActions,
  requestActions,
  validateCell,
  withRequestAction,
} from '../domain/request-actions';
import {
  acceptedSeasonIntents,
  seasonContextActions,
  withSeasonContextActions,
  SeasonContext,
  SeasonJoin,
} from '../domain/season-intent';

import { seasonJoinUpdate } from '../domain/season-join';
import { assertSavedInstance, optionalString, toRequestRecord } from './sql-request-record';
import { getSeasonContext, saveSeasonContexts } from './sql-season-contexts';
import { deliveryDue, deliveryPending } from '../domain/request-delivery';

import type { RequestSelector, RequestStore } from './request-store';
import type { TvState, TvTable } from '../domain/tv-state';
import { listTvState, putTvState } from './sql-tv-state';
import { goalsFromCell } from '../domain/episode-goals';
import { legacyRecoveryPending } from '../domain/request-notifications';
import { compactRequestEvents } from './notification-archive';
import { removeExpiredContexts } from './context-retention';

export class SqlRequestStore implements RequestStore {
  constructor(private readonly database: BotDatabase) {}

  async listTvState(table: TvTable): Promise<TvState[]> {
    return listTvState(this.database, table);
  }

  async putTvState(table: TvTable, state: TvState): Promise<void> {
    return serializeMutation(() => putTvState(this.database, table, state));
  }

  async getEpisodeRequests(): Promise<RequestRecord[]> {
    return (await this.loadRows())
      .map((row) => toRequestRecord(row.toObject() as Record<string, unknown>))
      .filter((row) => !!row.episode_goals);
  }

  async getOpenRequests(): Promise<RequestRecord[]> {
    return (await this.loadRows())
      .filter((row) => !isClosed({ status: row.get('status') }))
      .map((row) => toRequestRecord(row.toObject() as Record<string, unknown>));
  }

  async saveSeasonContexts(contexts: SeasonContext[]): Promise<void> {
    return serializeMutation(() => saveSeasonContexts(this.database, contexts));
  }

  async removeExpiredContexts(now: number): Promise<void> {
    return serializeMutation(() => removeExpiredContexts(this.database, now));
  }

  async getSeasonContext(token: string): Promise<SeasonContext | undefined> {
    return getSeasonContext(this.database, token);
  }

  private loadRows(): Promise<TableRow[]> {
    return this.database.table('requests').getRows();
  }

  async getRow(request: RequestSelector): Promise<RequestRecord | undefined> {
    const rows = await this.loadRows();
    const row = findRequestRow(rows, request);
    return row ? toRequestRecord(row.toObject() as Record<string, unknown>) : undefined;
  }

  async getRowsByUser(userId: number | string): Promise<RequestRecord[]> {
    const rows = await this.loadRows();
    return rows
      .filter((row) => requesterIds(String(row.get('users'))).includes(String(userId)))
      .map((row) => toRequestRecord(row.toObject() as Record<string, unknown>));
  }

  async getRecoverableRequests(now: number): Promise<RequestRecord[]> {
    return (await this.loadRows())
      .map((row) => toRequestRecord(row.toObject() as Record<string, unknown>))
      .filter((row) => deliveryDue(row, now))
      .slice(0, 1);
  }

  async hasPendingRecovery(): Promise<boolean> {
    return (await this.loadRows())
      .map((row) => toRequestRecord(row.toObject() as Record<string, unknown>))
      .some(
        (row) =>
          (deliveryPending(row) && row.delivery_status !== 'failed') || legacyRecoveryPending(row)
      );
  }

  async getNotificationRequests(now: number): Promise<RequestRecord[]> {
    return (await this.loadRows())
      .map((row) => toRequestRecord(row.toObject() as Record<string, unknown>))
      .filter((row) => legacyRecoveryPending(row, now))
      .slice(0, 1);
  }

  async getUnsentNotices(): Promise<RequestRecord[]> {
    // Si guarda a ogni messaggio: il testo grezzo evita di rileggere tutti gli avvisi già partiti.
    return (await this.loadRows())
      .filter((row) => String(row.get('episode_events') ?? '').includes('"attempts":0'))
      .map((row) => toRequestRecord(row.toObject() as Record<string, unknown>));
  }

  async saveRequest(request: RequestRecord): Promise<void> {
    return serializeMutation(async () => {
      if (!request.request_id) {
        throw new Error('Stable request identity required');
      }
      requestActions(request.action_ids);
      goalsFromCell(request.episode_goals);
      acceptedSeasonIntents(request.season_intents);
      if (request.season_intents) {
        validateCell(request.season_intents);
      }
      validateCell(request.users);
      const rows = await this.loadRows();
      const existing = findRequestRow(rows, { request_id: request.request_id });
      if (existing) {
        assertSavedInstance(
          toRequestRecord(existing.toObject() as Record<string, unknown>),
          request
        );
        return;
      }
      for (const actionId of requestActions(request.action_ids)) {
        if (findRequestRow(rows, { action_id: actionId })) {
          throw new Error('Request action already persisted');
        }
      }
      if (!isClosed(request) && findRequestRow(rows, { id: request.id, season: request.season })) {
        throw new Error('Open request already exists');
      }
      await this.database.table('requests').addRow(request);
    });
  }

  async updateRequest(request: RequestSelector, update: Partial<RequestRecord>): Promise<void> {
    return serializeMutation(() => this.applyUpdate(request, update));
  }

  private async applyUpdate(
    request: RequestSelector,
    update: Partial<RequestRecord>
  ): Promise<void> {
    if (update.episode_goals !== undefined) {
      goalsFromCell(update.episode_goals);
      validateCell(update.episode_goals);
    }
    const rows = await this.loadRows();
    if (!request.request_id && !request.timestamp && !(request.chat_id && request.msg_id)) {
      throw new Error('Stable request identity required');
    }
    const row = findRequestRow(rows, request);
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
        if (!keepsRequestActions(optionalString(row.get('action_ids')), update.action_ids)) {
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
      const changes = { ...update };
      if (changes.episode_events !== undefined) {
        changes.episode_events = validateCell(
          await compactRequestEvents(
            this.database,
            `request:${changes.request_id ?? row.get('request_id') ?? row.get('timestamp')}`,
            changes.episode_events,
            optionalString(row.get('episode_events'))
          )
        );
      }
      row.assign(changes);
      await row.save();
      return;
    }
    throw new Error('Request instance not found');
  }

  async updateMetadata(
    request: Pick<RequestRecord, 'id' | 'timestamp' | 'request_id' | 'season'>,
    update: RequestMetadataUpdate
  ): Promise<void> {
    return serializeMutation(() => this.applyMetadata(request, update));
  }

  private async applyMetadata(
    request: Pick<RequestRecord, 'id' | 'timestamp' | 'request_id' | 'season'>,
    update: RequestMetadataUpdate
  ): Promise<void> {
    const rows = await this.loadRows();
    const row = findRequestRow(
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
    actionId?: string,
    seasonJoin?: SeasonJoin
  ): Promise<RequestRecord> {
    return serializeMutation(async () => {
      const rows = await this.loadRows();
      const row = findRequestRow(rows, request);
      if (!row || isClosed({ status: row.get('status') })) {
        throw new Error('Request instance is closed or missing');
      }
      const current = toRequestRecord(row.toObject() as Record<string, unknown>);
      const seasonUpdate: Partial<RequestRecord> = {};
      if (seasonJoin) {
        const { context } = seasonJoin;
        if (
          !matchesRequestId(row, context.intent.imdbId) ||
          !sameSeason(row.get('season'), context.intent.season)
        ) {
          throw new Error('Explicit consent for this request instance required');
        }
        for (const action of seasonContextActions(context)) {
          const consumed = findRequestRow(rows, { action_id: action });
          if (consumed && consumed !== row) {
            throw new Error('Season context already consumed');
          }
        }
        Object.assign(seasonUpdate, seasonJoinUpdate(current, seasonJoin, userId));
      }
      if (actionId) {
        const prior = findRequestRow(rows, { action_id: actionId });
        if (prior && prior !== row) {
          throw new Error('Request action already persisted');
        }
      }
      const users = [...new Set([...requesterIds(String(row.get('users'))), String(userId)])].join(
        '&'
      );
      row.assign({
        users: validateCell(users),
        ...seasonUpdate,
        action_ids: withSeasonContextActions(
          withRequestAction(current.action_ids, actionId),
          seasonJoin?.context
        ),
        delivery_status: 'pending',
        delivery_next_retry_at: '',
      });
      await row.save();
      return toRequestRecord(row.toObject() as Record<string, unknown>);
    });
  }
}
