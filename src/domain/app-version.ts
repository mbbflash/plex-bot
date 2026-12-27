import { appBuild } from './app-build';

export const version = '3.0.1';
export const fallbackReleaseDate = '2026-12-27';
export const appVersion = {
  version,
  buildNumber: appBuild.buildNumber,
  releaseDate: appBuild.releaseDate ?? fallbackReleaseDate,
};
