import type { RequestRecord } from '../domain/request';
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
  listTvState?(table: TvTable): Promise<TvState[]>;
  putTvState?(table: TvTable, state: TvState): Promise<void>;
  getEpisodeRequests?(): Promise<RequestRecord[]>;
  getOpenRequests?(): Promise<RequestRecord[]>;
  /** Toglie le scelte scadute, che nessun pulsante può più usare. */
  removeExpiredContexts?(now: number): Promise<void>;
  getRecoverableRequests?(now: number): Promise<RequestRecord[]>;
  getNotificationRequests?(now: number): Promise<RequestRecord[]>;
  /** Le richieste con almeno un avviso mai tentato. */
  getUnsentNotices?(): Promise<RequestRecord[]>;
  hasPendingRecovery?(): Promise<boolean>;
  getRow(request: RequestSelector): Promise<RequestRecord | undefined>;
  getRowsByUser(userId: number | string): Promise<RequestRecord[]>;
  saveRequest(request: RequestRecord): Promise<void>;
  updateRequest(request: RequestSelector, update: Partial<RequestRecord>): Promise<void>;
  addUser(
    request: RequestSelector,
    userId: number | string,
    actionId?: string
  ): Promise<RequestRecord>;
}
