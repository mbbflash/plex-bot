import { findRequestRow, matchesRequestId } from './sheet-request-selector';
import { GoogleSpreadsheetRow, GoogleSpreadsheetWorksheet } from 'google-spreadsheet';
import { createDocument } from './google-document';
import { isClosed, RequestRecord, requesterIds, sameSeason } from '../domain/request';
import type { RequestMetadataUpdate } from '../domain/request-metadata';
import { requestActions, validateCell, withRequestAction } from '../domain/request-actions';
import {
  readSheetValue,
  invalidateSheetReads,
  mutateSheets,
  withSheetReadScope,
} from './sheet-read-scope';
import {
  acceptedSeasonIntents,
  seasonContextActions,
  withSeasonContextActions,
  SeasonContext,
  SeasonJoin,
} from '../domain/season-intent';

import { seasonJoinUpdate } from '../domain/season-join';
import { assertSavedInstance, optionalString, toRequestRecord } from './sheet-request-record';
import { getSeasonContext, requireSheetHeaders, saveSeasonContexts } from './sheet-season-contexts';
import { deliveryDue, deliveryPending } from '../domain/request-delivery';

import type { RequestSelector, RequestStore } from './request-store';
import type { TvState, TvTable } from '../domain/tv-state';
import { listTvState, putTvState } from './sheet-tv-state';
import { goalsFromCell } from '../domain/episode-goals';
import { legacyRecoveryPending } from '../domain/request-notifications';
import { compactRequestEvents } from './notification-archive';
export type { RequestSelector, RequestStore } from './request-store';

export class SheetRequestStore implements RequestStore {
  constructor(private readonly doc = createDocument()) {}

  withReadScope = withSheetReadScope;

  async listTvState(table: TvTable): Promise<TvState[]> {
    return listTvState(this.doc, table);
  }

  async putTvState(table: TvTable, state: TvState): Promise<void> {
    return mutateSheets(this.doc, () => putTvState(this.doc, table, state));
  }

  async getEpisodeRequests(): Promise<RequestRecord[]> {
    return (await this.loadRows())
      .map((row) => toRequestRecord(row.toObject() as Record<string, unknown>))
      .filter((row) => !!row.episode_goals);
  }

  async saveSeasonContexts(contexts: SeasonContext[]): Promise<void> {
    return mutateSheets(this.doc, () => saveSeasonContexts(this.doc, contexts));
  }

  async getSeasonContext(token: string): Promise<SeasonContext | undefined> {
    return getSeasonContext(this.doc, token);
  }

  /** Carica il primo foglio, che costituisce l'archivio storico delle richieste. */
  async loadSheet(): Promise<GoogleSpreadsheetWorksheet> {
    await readSheetValue(this.doc, 'info', () => this.doc.loadInfo());
    return this.doc.sheetsById[0];
  }

  private async loadRows(
    requiredHeaders: string[] = []
  ): Promise<GoogleSpreadsheetRow<RequestRecord>[]> {
    const sheet = await this.loadSheet();
    const rows = await readSheetValue(this.doc, 'requests', () => sheet.getRows<RequestRecord>());
    if (requiredHeaders.length) {
      requireSheetHeaders(sheet, requiredHeaders);
    }
    return rows;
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

  async saveRequest(request: RequestRecord): Promise<void> {
    return mutateSheets(this.doc, async () => {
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
      const sheet = await this.loadSheet();
      const rows = await readSheetValue(this.doc, 'requests', () => sheet.getRows<RequestRecord>());
      if (request.episode_goals) {
        requireSheetHeaders(sheet, ['episode_goals', 'episode_events', 'legacy_verification']);
      }
      if (request.season_intents) {
        requireSheetHeaders(sheet, ['season_intents', 'action_ids']);
      }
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
      try {
        await sheet.addRow({ ...request });
        invalidateSheetReads(this.doc, 'requests');
      } catch (error) {
        invalidateSheetReads(this.doc);
        const saved = findRequestRow(await this.loadRows(), { request_id: request.request_id });
        if (!saved) {
          throw error;
        }
        assertSavedInstance(toRequestRecord(saved.toObject() as Record<string, unknown>), request);
      }
    });
  }

  async updateRequest(request: RequestSelector, update: Partial<RequestRecord>): Promise<void> {
    return mutateSheets(this.doc, () => this.applyUpdate(request, update));
  }

  private async applyUpdate(
    request: RequestSelector,
    update: Partial<RequestRecord>
  ): Promise<void> {
    if (update.episode_goals !== undefined) {
      goalsFromCell(update.episode_goals);
      validateCell(update.episode_goals);
    }
    const rows = await this.loadRows([
      ...(update.episode_goals !== undefined
        ? ['episode_goals', 'episode_events', 'legacy_verification']
        : []),
      ...(update.episode_events !== undefined ? ['episode_events'] : []),
    ]);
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
      const changes = { ...update };
      if (changes.episode_events !== undefined) {
        changes.episode_events = validateCell(
          await compactRequestEvents(
            this.doc,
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
    return mutateSheets(this.doc, () => this.applyMetadata(request, update));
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
    return mutateSheets(this.doc, async () => {
      const rows = await this.loadRows(
        seasonJoin
          ? ['season_intents', 'action_ids', 'log_coverage', 'log_observed_at', 'delivery_status']
          : []
      );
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
