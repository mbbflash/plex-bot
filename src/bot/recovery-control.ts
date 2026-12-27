import type {
  FastRecoveryTick,
  RecoveryScheduler,
  RecoveryStateStore,
  RecoveryState,
} from '../domain/recovery-control';
import type { RecoveryPanelStore } from '../domain/recovery-panel';
import { deliveryMetric } from './delivery-metrics';

export interface RecoveryAdapters {
  store: RecoveryStateStore;
  scheduler: RecoveryScheduler;
  panelStore?: RecoveryPanelStore;
  updatePanel?: (mode: RecoveryState['mode']) => Promise<void>;
}

export class RecoveryControl {
  constructor(
    private readonly adapters: RecoveryAdapters,
    private readonly recover: () => Promise<void>,
    private readonly now = Date.now,
    private readonly hasPendingRecovery?: () => Promise<boolean>
  ) {}

  async start(): Promise<void> {
    const state = await this.adapters.store.read();
    const time = this.now();
    if (state.mode !== 'fast') {
      await this.adapters.store.write({ ...state, mode: 'fast', startedAt: time });
    }
    try {
      await this.adapters.scheduler.setEnabled(true);
      if (state.mode !== 'fast' || time - state.lastTickAt >= 60_000) {
        await this.adapters.scheduler.kick(new Date(time).toISOString());
      }
    } finally {
      await this.refreshPanel('fast');
    }
  }

  async stop(): Promise<void> {
    const state = await this.adapters.store.read();
    if (state.mode !== 'normal') {
      await this.adapters.store.write({ ...state, mode: 'normal' });
    }
    try {
      await this.adapters.scheduler.setEnabled(false);
    } finally {
      await this.refreshPanel('normal');
    }
  }

  private async refreshPanel(mode: RecoveryState['mode']): Promise<void> {
    try {
      await this.adapters.updatePanel?.(mode);
    } catch {
      deliveryMetric('RecoveryError');
    }
  }

  async refresh(): Promise<void> {
    const state = await this.adapters.store.read();
    await this.adapters.scheduler.setEnabled(state.mode === 'fast');
    await this.adapters.updatePanel?.(state.mode);
  }

  async status(): Promise<string> {
    const state = await this.adapters.store.read();
    return state.mode === 'fast'
      ? '⚡ Verifica rapida attiva\nCirca ogni 30 secondi, al massimo una scheda per giro. Torna automaticamente a ogni 30 minuti quando il recupero è concluso.\nPer fermarla: /verifica_ferma'
      : '🟢 Verifica normale\nOgni 30 minuti, al massimo una scheda per giro.\nPer accelerarla: /verifica_avvia';
  }

  async normalTick(): Promise<void> {
    const state = await this.adapters.store.read();
    try {
      await this.adapters.scheduler.setEnabled(state.mode === 'fast');
      if (state.mode === 'normal') {
        await this.recover();
      }
    } finally {
      await this.refreshPanel(state.mode);
    }
  }

  async fastTick(event: FastRecoveryTick): Promise<void> {
    const state = await this.adapters.store.read();
    const time = this.now();
    const origin = Date.parse(event.time);
    const slot = event.tick * 30_000;
    if (
      state.mode !== 'fast' ||
      !Number.isFinite(origin) ||
      origin < state.startedAt ||
      origin > time ||
      time - origin > 120_000 ||
      !Number.isSafeInteger(event.tick) ||
      ![Math.floor(origin / 30_000), Math.floor(origin / 30_000) + 1].includes(event.tick) ||
      slot > time ||
      slot <= state.lastTickAt
    ) {
      return;
    }
    await this.adapters.store.write({ ...state, lastTickAt: slot });
    await this.recover();
    if (this.hasPendingRecovery && !(await this.hasPendingRecovery())) {
      await this.stop();
    }
  }
}
