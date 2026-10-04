import { appBuild } from './app-build';

export const version = '2.3';
export const fallbackReleaseDate = '2026-10-04';
export const appVersion = {
  version,
  buildNumber: appBuild.buildNumber,
  releaseDate: appBuild.releaseDate ?? fallbackReleaseDate,
};
