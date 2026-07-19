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

const defaultLogger = (event: PlexServerStatusDiagnostic): void => {
  console.info('Plex server status', event);
};

export class LivePlexServerStatus implements PlexServerStatus {
  private pending?: Promise<PlexServerStatusResult>;
  private readonly budgetMs: number;
  private readonly now: () => number;
  private readonly log: (event: PlexServerStatusDiagnostic) => void;

  constructor(
    private readonly client: PlexClient,
    options: PlexServerStatusOptions = {}
  ) {
    this.budgetMs = options.budgetMs ?? 5_000;
    this.now = options.now ?? Date.now;
    this.log = options.log ?? defaultLogger;
  }

  check(): Promise<PlexServerStatusResult> {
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
    this.log({
      status,
      durationMs: Math.max(0, this.now() - startedAt),
      ...(reason ? { reason } : {}),
    });
    return status;
  }
}
