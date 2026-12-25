import { appBuild } from './app-build';

export const version = '2.14';
export const fallbackReleaseDate = '2026-12-25';
export const appVersion = {
  version,
  buildNumber: appBuild.buildNumber,
  releaseDate: appBuild.releaseDate ?? fallbackReleaseDate,
};
