import { appBuild } from './app-build';

export const version = '2.6';
export const fallbackReleaseDate = '2026-10-16';
export const appVersion = {
  version,
  buildNumber: appBuild.buildNumber,
  releaseDate: appBuild.releaseDate ?? fallbackReleaseDate,
};
