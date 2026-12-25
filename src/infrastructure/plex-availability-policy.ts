import type { AvailabilityResult, PlexFailureReason } from '../domain/plex-availability';
import type { InventoryStorage } from './plex-inventory';
import { isTimeoutError, PlexClientError } from './plex-client-error';

export type AvailabilityPath = 'fast' | 'inventory' | 'recent' | 'cooldown';

export interface PlexAvailabilityPolicy {
  /** Budget complessivo di un singolo controllo. */
  budgetMs: number;
  /** Budget dell'aggiornamento dell'inventario, indipendente dal controllo che lo avvia. */
  refreshBudgetMs: number;
  /** Cooldown dopo errori di rete, HTTP, identità, librerie o risposte non valide. */
  cooldownMs: number;
  /** Cooldown dopo un timeout senza aggiornamento dell'inventario in corso. */
  timeoutCooldownMs: number;
  resultTtlMs: number;
  /** Oltre questa età l'inventario si usa ancora, ma intanto se ne legge uno nuovo. */
  freshMs: number;
  /** Età oltre la quale una scheda illeggibile fa rileggere l'inventario. */
  staleTitleMs: number;
}

export interface PlexAvailabilityDiagnostic {
  path: AvailabilityPath;
  status: AvailabilityResult['status'];
  durationMs: number;
  /** Vero se il controllo ha dovuto attendere un aggiornamento dell'inventario. */
  awaitedRefresh: boolean;
  reason?: string;
}

export interface PlexInventoryRefreshDiagnostic {
  status: 'ok' | 'failed';
  durationMs: number;
  reason?: PlexFailureReason;
  movies?: number;
  series?: number;
}

export interface CachedPlexAvailabilityOptions {
  /** Assente in locale, dove il processo resta vivo più a lungo. */
  storage?: InventoryStorage;
  /** Età massima dell'inventario usato mentre Plex non si lascia rileggere. */
  ttlMs?: number;
  now?: () => number;
  policy?: Partial<PlexAvailabilityPolicy>;
  log?: (event: PlexAvailabilityDiagnostic) => void;
  logRefresh?: (event: PlexInventoryRefreshDiagnostic) => void;
}

export interface CheckTrace {
  awaitedRefresh: boolean;
}

export const defaultPolicy: PlexAvailabilityPolicy = {
  budgetMs: 8_000,
  // Una libreria grande può richiedere più di `budgetMs`, ma chi cerca non aspetta oltre quello.
  refreshBudgetMs: 25_000,
  cooldownMs: 60_000,
  timeoutCooldownMs: 15_000,
  resultTtlMs: 2 * 60_000,
  // Poco più dei 30 minuti tra una lettura anticipata e l'altra.
  freshMs: 40 * 60_000,
  staleTitleMs: 10 * 60_000,
};

export const defaultLogger = (event: PlexAvailabilityDiagnostic): void => {
  console.info('Plex availability', event);
};

export const defaultRefreshLogger = (event: PlexInventoryRefreshDiagnostic): void => {
  console.info('Plex inventory refresh', event);
};

export const failureReason = (error: unknown): PlexFailureReason =>
  error instanceof PlexClientError
    ? error.reason
    : isTimeoutError(error)
      ? 'timeout'
      : 'invalid-response';

/** Attende `promise` finché `signal` non scade, senza interrompere il lavoro sottostante. */
export const untilAborted = <T>(promise: Promise<T>, signal: AbortSignal): Promise<T> => {
  if (signal.aborted) {
    return Promise.reject(signal.reason as Error);
  }
  return new Promise<T>((resolve, reject) => {
    const onAbort = (): void => reject(signal.reason as Error);
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener('abort', onAbort);
        resolve(value);
      },
      (error: unknown) => {
        signal.removeEventListener('abort', onAbort);
        reject(error as Error);
      }
    );
  });
};
