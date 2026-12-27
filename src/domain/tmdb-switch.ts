/** Scelta degli amministratori su TMDB; esiste solo quando TMDB è configurato. */
export interface TmdbSwitch {
  enabled(): Promise<boolean>;
  set(enabled: boolean): Promise<void>;
}
