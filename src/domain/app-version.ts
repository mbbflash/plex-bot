import { appBuild } from './app-build';

export const version = '3.5.0';
export const fallbackReleaseDate = '2026-12-29';
export const appVersion = {
  version,
  buildNumber: appBuild.buildNumber,
  releaseDate: appBuild.releaseDate ?? fallbackReleaseDate,
};
