import { disabledPlexAvailability } from '../domain/plex-availability';
import { disabledPlexServerStatus } from '../domain/plex-server-status';
import { imdbMetadataProvider } from '../infrastructure/imdb';
import type { HandlerDependencies, ResolvedDependencies } from './types';

/**
 * Unico punto in cui si applicano i default: IMDb per i metadati, Plex disabilitato se non
 * configurato. È idempotente, così ogni punto d'ingresso degli handler può chiamarla.
 */
export const withDefaultDependencies = <Dependencies extends HandlerDependencies>(
  dependencies: Dependencies
): Dependencies & ResolvedDependencies => ({
  ...dependencies,
  plex: dependencies.plex ?? disabledPlexAvailability,
  plexStatus: dependencies.plexStatus ?? disabledPlexServerStatus,
  metadata: dependencies.metadata ?? imdbMetadataProvider,
});
