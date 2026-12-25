import { DurableObject, type DurableObjectState } from 'cloudflare:workers';
import type { Update } from 'grammy/types';
import type { PlexBot } from '../bot/create-bot';
import { operationName } from '../bot/operation-name';
import environmentConfig from '../config/environment';
import { configuredBot, prepareTables } from '../configured-bot';
import { withSafeErrors } from '../domain/safe-error';
import { resetSerialQueues } from '../domain/serial-queue';
import { SheetMirror } from '../infrastructure/sheet-mirror';
import { SqlDocument } from '../infrastructure/sql-document';
import { savedInventory } from './saved-inventory';
import { AlarmJobs, FAST_RECOVERY_MS } from './alarm-jobs';
import { maintenance, type MaintenanceRequest, type MaintenanceResult } from './maintenance';

/**
 * Tutto il bot, in un'unica istanza con il proprio database. Cloudflare la esegue una sola volta
 * alla volta nel mondo: è la garanzia di un solo scrittore che su AWS dà reservedConcurrency.
 */
export class PlexBotObject extends DurableObject {
  private readonly bot: PlexBot;
  private readonly jobs: AlarmJobs;
  private readonly database: SqlDocument;
  private readonly mirror?: SheetMirror;
  private cold = true;

  constructor(ctx: DurableObjectState, env: unknown) {
    super(ctx, env);
    resetSerialQueues();
    const database = new SqlDocument(ctx.storage.sql);
    this.database = database;
    this.jobs = new AlarmJobs(ctx.storage);
    this.bot = configuredBot(
      environmentConfig.production(),
      () => database,
      this.jobs,
      savedInventory(ctx.storage.sql)
    );
    if (process.env.GOOGLE_SPREADSHEET_ID?.trim()) {
      // Le librerie Google sono metà del codice: si caricano solo quando serve la copia.
      this.mirror = new SheetMirror(database, async () => {
        const { createDocument } = await import('../infrastructure/google-document.js');
        return createDocument();
      });
    }
    void ctx.blockConcurrencyWhile(async () => {
      // L'ultima tabella preparata: se c'è, ci sono anche le altre.
      if (!(await database.read('bot_panels')).length) {
        await prepareTables(database);
      }
    });
  }

  async update(body: string): Promise<void> {
    const update = JSON.parse(body) as Update;
    this.measure(operationName(update));
    await withSafeErrors(async () => {
      try {
        await this.bot.handleUpdate(update);
      } finally {
        await this.scheduleCopy();
      }
    });
  }

  async recover(): Promise<void> {
    this.measure('recupero ogni 30 minuti');
    await withSafeErrors(async () => {
      try {
        await this.bot.recoverLogs();
      } finally {
        await this.mirror?.copyAll();
      }
    });
  }

  async maintain(request: MaintenanceRequest): Promise<MaintenanceResult> {
    this.measure('manutenzione');
    if (request.action === 'copy') {
      const ok = Boolean(await this.mirror?.copyAll());
      return { report: { ok, ...(!ok && { problem: 'copy-incomplete' }) }, restart: false };
    }
    return withSafeErrors(() => maintenance(this.ctx, request, prepareTables));
  }

  /** Chiude questa istanza; la prossima chiamata riparte dai dati appena importati o ripristinati. */
  async restart(): Promise<void> {
    this.ctx.abort('maintenance');
  }

  /** Un ripristino riporta indietro l'elenco dei lavori, ma non è detto che valga per la sveglia. */
  async resume(): Promise<MaintenanceResult> {
    await this.jobs.arm();
    return this.maintain({ action: 'status' });
  }

  async alarm(): Promise<void> {
    const due = await this.jobs.takeDue();
    this.measure(due.join(' + ') || 'sveglia');
    if (due.includes('fast-recovery')) {
      const now = Date.now();
      await this.jobs.schedule('fast-recovery', now + FAST_RECOVERY_MS);
      await withSafeErrors(() =>
        this.bot.fastRecovery({
          task: 'fast-recover-request-logs',
          time: new Date(now).toISOString(),
          tick: Math.floor(now / FAST_RECOVERY_MS),
        })
      );
    }
    if (due.includes('sheets-copy')) {
      await this.mirror?.copyChanges();
    }
  }

  /** La copia ha una sua esecuzione: chi usa il bot non la aspetta e non ne paga la CPU. */
  private async scheduleCopy(): Promise<void> {
    if (this.mirror && this.database.hasChanges()) {
      await this.jobs.schedule('sheets-copy', Date.now() + 1_000);
    }
  }

  private measure(operation: string): void {
    console.log(JSON.stringify({ operation, cold: this.cold }));
    this.cold = false;
  }
}
