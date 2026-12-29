import { appBuild } from './app-build';

export const version = '3.4.1';
export const fallbackReleaseDate = '2026-12-29';
export const appVersion = {
  version,
  buildNumber: appBuild.buildNumber,
  releaseDate: appBuild.releaseDate ?? fallbackReleaseDate,
};
