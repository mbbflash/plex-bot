import { disabledPlexAvailability } from '../domain/plex-availability';
import { disabledPlexServerStatus } from '../domain/plex-server-status';
import { ImdbTitles } from '../infrastructure/imdb-titles';
import type { HandlerDependencies, ResolvedDependencies } from './types';

/**
 * Unico punto in cui si applicano i default: IMDb per i titoli, Plex disabilitato se non
 * configurato. È idempotente, così ogni punto d'ingresso degli handler può chiamarla.
 */
export const withDefaultDependencies = <Dependencies extends HandlerDependencies>(
  dependencies: Dependencies
): Dependencies & ResolvedDependencies => ({
  ...dependencies,
  plex: dependencies.plex ?? disabledPlexAvailability,
  plexStatus: dependencies.plexStatus ?? disabledPlexServerStatus,
  titles: dependencies.titles ?? new ImdbTitles(),
});
