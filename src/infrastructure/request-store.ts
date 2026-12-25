import type { RequestRecord } from '../domain/request';
import type { RequestMetadataUpdate } from '../domain/request-metadata';
import type { SeasonContext, SeasonJoin } from '../domain/season-intent';
import type { TvState, TvTable } from '../domain/tv-state';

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
  withReadScope?<Value>(work: () => Promise<Value>): Promise<Value>;
  listTvState?(table: TvTable): Promise<TvState[]>;
  putTvState?(table: TvTable, state: TvState): Promise<void>;
  getEpisodeRequests?(): Promise<RequestRecord[]>;
  saveSeasonContexts?(contexts: SeasonContext[]): Promise<void>;
  /** Toglie le scelte scadute, che nessun pulsante può più usare. */
  removeExpiredContexts?(now: number): Promise<void>;
  getSeasonContext?(token: string): Promise<SeasonContext | undefined>;
  getRecoverableRequests?(now: number): Promise<RequestRecord[]>;
  getNotificationRequests?(now: number): Promise<RequestRecord[]>;
  hasPendingRecovery?(): Promise<boolean>;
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
    actionId?: string,
    seasonJoin?: SeasonJoin
  ): Promise<RequestRecord>;
}

export const withStoreReads = <Value>(store: RequestStore, work: () => Promise<Value>) =>
  store.withReadScope ? store.withReadScope(work) : work();
