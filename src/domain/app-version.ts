import { appBuild } from './app-build';

export const version = '2.8';
export const fallbackReleaseDate = '2026-12-23';
export const appVersion = {
  version,
  buildNumber: appBuild.buildNumber,
  releaseDate: appBuild.releaseDate ?? fallbackReleaseDate,
};
