import { appBuild } from './app-build';

export const version = '3.4.0';
export const fallbackReleaseDate = '2026-12-28';
export const appVersion = {
  version,
  buildNumber: appBuild.buildNumber,
  releaseDate: appBuild.releaseDate ?? fallbackReleaseDate,
};
