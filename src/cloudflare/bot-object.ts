import { DurableObject, type DurableObjectState } from 'cloudflare:workers';
import type { Update } from 'grammy/types';
import type { PlexBot } from '../bot/create-bot';
import { operationName } from '../bot/operation-name';
import environmentConfig from '../config/environment';
import { configuredBot, prepareTables } from '../configured-bot';
import { safeError, withSafeErrors } from '../domain/safe-error';
import { resetSerialQueues } from '../domain/serial-queue';
import { SheetMirror } from '../infrastructure/sheet-mirror';
import { BotDatabase } from '../infrastructure/bot-database';
import { readUsage, usageConfig } from '../infrastructure/cloudflare-usage';
import { SqlViewing } from '../infrastructure/sql-viewing';
import { SqlRadar } from '../infrastructure/sql-radar';
import { SqlRecap } from '../infrastructure/sql-recap';
import { savedInventory } from './saved-inventory';
import { newSeriesRound } from '../bot/tv-recovery';
import { AlarmJobs, FAST_RECOVERY_MS, PLEX_CHECK_MS, type JobName } from './alarm-jobs';
import { FailedUpdates } from './failed-updates';
import { Guard } from './guard';
import { watchdogConfig } from './watchdog';
import { maintenance, type MaintenanceRequest, type MaintenanceResult } from './maintenance';

/**
 * Tutto il bot, in un'unica istanza con il proprio database. Cloudflare la esegue una sola volta
 * alla volta nel mondo: è la garanzia di un solo scrittore.
 */
export class PlexBotObject extends DurableObject {
  private readonly bot: PlexBot;
  private readonly jobs: AlarmJobs;
  private readonly database: BotDatabase;
  private readonly mirror?: SheetMirror;
  private readonly guard: Guard;
  private readonly failures: FailedUpdates;
  private readonly usage = usageConfig(process.env);
  private round = newSeriesRound();
  private cold = true;

  constructor(ctx: DurableObjectState, env: unknown) {
    super(ctx, env);
    resetSerialQueues();
    const database = new BotDatabase(ctx.storage.sql);
    this.database = database;
    this.jobs = new AlarmJobs(ctx.storage);
    this.failures = new FailedUpdates(ctx.storage.sql);
    const environment = environmentConfig.production();
    this.bot = configuredBot(environment, database, this.jobs, {
      inventory: savedInventory(ctx.storage.sql),
      recap: {
        store: new SqlRecap(ctx.storage.sql, database),
        schedule: () => this.jobs.schedule('recap', Date.now()),
      },
      statistics: {
        store: new SqlViewing(ctx.storage.sql),
        schedule: () => this.jobs.schedule('statistics', Date.now()),
      },
      radar: {
        store: new SqlRadar(ctx.storage.sql),
        schedule: () => this.jobs.schedule('radar', Date.now()),
      },
    });
    if (process.env.GOOGLE_SPREADSHEET_ID?.trim()) {
      // Le librerie Google sono metà del codice: si caricano solo quando serve la copia.
      this.mirror = new SheetMirror(database, async () => {
        const { createDocument } = await import('../infrastructure/google-document.js');
        return createDocument();
      });
    }
    this.guard = new Guard({
      sql: ctx.storage.sql,
      database,
      tell: (text) => this.bot.api.sendMessage(environment.logChannel, text),
      webhook: () => this.bot.api.getWebhookInfo(),
      plexReachable: this.bot.plexReachable,
      usage: this.usage && (() => readUsage(this.usage!)),
      watchdog: watchdogConfig(process.env),
    });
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
      } catch (error) {
        if (!this.failures.shouldGiveUp(update.update_id)) {
          throw error;
        }
        console.error('Update abandoned after repeated failures', safeError(error));
      } finally {
        await this.scheduleCopy();
      }
    });
  }

  async recover(): Promise<void> {
    this.measure('recupero ogni 30 minuti');
    await withSafeErrors(async () => {
      try {
        await this.bot.recoverLogs({ series: false });
      } finally {
        await this.scheduleRound();
      }
    });
  }

  async maintain(request: MaintenanceRequest): Promise<MaintenanceResult> {
    this.measure('manutenzione');
    if (request.action === 'copy') {
      const ok = Boolean(await this.mirror?.copyAll());
      return { report: { ok, ...(!ok && { problem: 'copy-incomplete' }) }, restart: false };
    }
    if (request.action === 'backup') {
      const ok = await this.guard.backup();
      const problem = ok === undefined ? 'backup-off' : 'backup-failed';
      return { report: { ok: Boolean(ok), ...(!ok && { problem }) }, restart: false };
    }
    const { report, restart } = await withSafeErrors(() =>
      maintenance(this.ctx, request, prepareTables)
    );
    return { report: { ...report, asleep: Boolean(process.env.BOT_STANDBY) }, restart };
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
    // I lavori restano in elenco: il primo giro dopo il risveglio rimette la sveglia.
    if (process.env.BOT_STANDBY) {
      return;
    }
    const job = await this.jobs.takeNext();
    this.measure(job ?? 'sveglia');
    if (job) {
      await withSafeErrors(() => this.work[job]());
    }
  }

  private readonly work: Record<JobName, () => Promise<void>> = {
    'fast-recovery': async () => {
      const now = Date.now();
      await this.jobs.schedule('fast-recovery', now + FAST_RECOVERY_MS);
      await this.bot.fastRecovery({
        task: 'fast-recover-request-logs',
        time: new Date(now).toISOString(),
        tick: Math.floor(now / FAST_RECOVERY_MS),
      });
    },
    plex: () => this.bot.refreshPlex(),
    arrivals: () => this.bot.announceArrivals(),
    // Controlla anche i consumi: una sveglia in più userebbe altra quota.
    'plex-check': async () => {
      await this.jobs.schedule('plex-check', Date.now() + PLEX_CHECK_MS);
      await this.guard.checkUsage();
      if (await this.guard.checkPlex()) {
        await this.jobs.schedule('plex', Date.now());
      }
      await this.bot.statistics?.sample();
    },
    series: async () => {
      if (await this.bot.recoverSeries(this.round)) {
        await this.jobs.schedule('series', Date.now());
      }
    },
    'sheets-copy': async () => {
      await this.mirror?.copyChanges();
      await this.continueCopy();
    },
    'sheets-check': async () => {
      if (this.mirror) {
        this.guard.sheetsCopied(await this.mirror.copyAll());
        await this.continueCopy();
      }
    },
    recap: async () => {
      try {
        await this.bot.recap?.run();
      } finally {
        await this.scheduleCopy();
      }
    },
    statistics: async () => {
      if (await this.bot.statistics?.run()) {
        await this.jobs.schedule('statistics', Date.now());
      }
    },
    radar: async () => {
      const wait = await this.bot.radar?.run();
      if (wait !== undefined) {
        await this.jobs.schedule('radar', Date.now() + wait);
      }
    },
    guard: async () => {
      await this.guard.check();
      if (this.guard.backupDue()) {
        await this.jobs.schedule('backup', Date.now());
      }
    },
    backup: async () => {
      await this.guard.backup();
    },
  };

  /** Il giro dei 30 minuti, un'esecuzione per lavoro. Il controllo viene per ultimo. */
  private async scheduleRound(): Promise<void> {
    this.round = newSeriesRound();
    const now = Date.now();
    await this.jobs.schedule('plex', now);
    await this.jobs.schedule('series', now + 1);
    await this.jobs.schedule('sheets-check', now + 2);
    await this.jobs.schedule('guard', now + 3);
    if (this.bot.recap?.due()) {
      await this.jobs.schedule('recap', now + 5);
    }
    if (this.bot.statistics?.due()) {
      await this.jobs.schedule('statistics', now + 6);
    }
    if (this.bot.radar?.due()) {
      await this.jobs.schedule('radar', now + 7);
    }
    // Dopo la rilettura della libreria.
    await this.jobs.schedule('arrivals', now + 8);
    if (this.bot.plexReachable || this.usage) {
      // Da qui si ripete da solo; il giro lo rimette in moto se si fosse interrotto.
      await this.jobs.schedule('plex-check', now + 4);
    }
  }

  /** Google accetta 60 scritture al minuto: una copia lunga prosegue dopo un minuto. */
  private async continueCopy(): Promise<void> {
    if (this.mirror?.unfinished()) {
      await this.jobs.schedule('sheets-copy', Date.now() + 60_000);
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
