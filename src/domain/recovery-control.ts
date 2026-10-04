export interface RecoveryState {
  mode: 'normal' | 'fast';
  startedAt: number;
  lastTickAt: number;
}

export const initialRecoveryState = (): RecoveryState => ({
  mode: 'normal',
  startedAt: 0,
  lastTickAt: 0,
});

export const parseRecoveryState = (value: Record<string, unknown>): RecoveryState => {
  const mode = value.mode;
  const startedAt = Number(value.started_at);
  const lastTickAt = Number(value.last_tick_at);
  if (
    !['normal', 'fast'].includes(String(mode)) ||
    !Number.isSafeInteger(startedAt) ||
    !Number.isSafeInteger(lastTickAt) ||
    startedAt < 0 ||
    lastTickAt < 0 ||
    value.started_at === undefined ||
    value.last_tick_at === undefined ||
    !/^\d+$/.test(String(value.started_at)) ||
    !/^\d+$/.test(String(value.last_tick_at))
  ) {
    throw new Error('Invalid recovery control state');
  }
  return { mode: mode as RecoveryState['mode'], startedAt, lastTickAt };
};

export interface RecoveryStateStore {
  read(): Promise<RecoveryState>;
  write(state: RecoveryState): Promise<void>;
}

export interface RecoveryScheduler {
  setEnabled(enabled: boolean): Promise<void>;
  kick(time: string): Promise<void>;
}

export interface FastRecoveryTick {
  task: 'fast-recover-request-logs';
  time: string;
  tick: number;
}
