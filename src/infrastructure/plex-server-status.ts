import type { PlexFailureReason } from '../domain/plex-availability';
import type { PlexServerStatus, PlexServerStatusResult } from '../domain/plex-server-status';
import type { PlexClient } from './plex-client';
import { PlexClientError } from './plex-client-error';

export interface PlexServerStatusDiagnostic {
  status: PlexServerStatusResult;
  durationMs: number;
  reason?: PlexFailureReason;
}

interface PlexServerStatusOptions {
  budgetMs?: number;
  now?: () => number;
  log?: (event: PlexServerStatusDiagnostic) => void;
}

const REPEAT_MS = 20_000;

const defaultLogger = (event: PlexServerStatusDiagnostic): void => {
  console.info('Plex server status', event);
};

export class LivePlexServerStatus implements PlexServerStatus {
  private pending?: Promise<PlexServerStatusResult>;
  private last?: { status: PlexServerStatusResult; until: number };
  private readonly budgetMs: number;
  private readonly now: () => number;
  private readonly log: (event: PlexServerStatusDiagnostic) => void;

  constructor(
    private readonly client: PlexClient,
    options: PlexServerStatusOptions = {}
  ) {
    this.budgetMs = options.budgetMs ?? 8_000;
    this.now = options.now ?? Date.now;
    this.log = options.log ?? defaultLogger;
  }

  /** Chi ripete la domanda riceve la risposta di poco prima, senza far aspettare gli altri. */
  check(): Promise<PlexServerStatusResult> {
    if (this.last && this.last.until > this.now()) {
      return Promise.resolve(this.last.status);
    }
    if (!this.pending) {
      const pending = this.probe().finally(() => {
        if (this.pending === pending) {
          this.pending = undefined;
        }
      });
      this.pending = pending;
    }
    return this.pending;
  }

  private async probe(): Promise<PlexServerStatusResult> {
    const startedAt = this.now();
    let status: PlexServerStatusResult = 'up';
    let reason: PlexFailureReason | undefined;
    try {
      await this.client.probeServer(AbortSignal.timeout(this.budgetMs));
    } catch (error) {
      reason = error instanceof PlexClientError ? error.reason : 'invalid-response';
      status =
        error instanceof PlexClientError && error.endpointFailure ? 'unreachable' : 'unknown';
    }
    this.last = { status, until: this.now() + REPEAT_MS };
    this.log({
      status,
      durationMs: Math.max(0, this.now() - startedAt),
      ...(reason ? { reason } : {}),
    });
    return status;
  }
}
