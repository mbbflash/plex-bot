/** Valori scritti nel codice pubblicato dal comando di rilascio; in locale non esistono. */
declare const BOT_BUILD_NUMBER: number | undefined;
declare const BOT_RELEASE_DATE: string | undefined;

export const appBuild: { buildNumber: number; releaseDate?: string } = {
  buildNumber: typeof BOT_BUILD_NUMBER === 'undefined' ? 0 : BOT_BUILD_NUMBER,
  releaseDate: typeof BOT_RELEASE_DATE === 'undefined' ? undefined : BOT_RELEASE_DATE,
};
