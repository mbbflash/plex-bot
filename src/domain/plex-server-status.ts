export type PlexServerStatusResult = 'up' | 'unreachable' | 'unknown';

export interface PlexServerStatus {
  check(): Promise<PlexServerStatusResult>;
}

export const disabledPlexServerStatus: PlexServerStatus = {
  check: async () => 'unknown',
};
