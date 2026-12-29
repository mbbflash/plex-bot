import { DurableObject, type DurableObjectState } from 'cloudflare:workers';
import type { Update } from 'grammy/types';
import type { PlexBot } from '../bot/create-bot';
import { operationName } from '../bot/operation-name';
import environmentConfig from '../config/environment';
import { configuredBot, prepareTables } from '../configured-bot';
import { safeError, withSafeErrors } from '../domain/safe-error';
import { resetSerialQueues } from '../domain/serial-queue';
import { SheetReport } from '../infrastructure/sheet-report';
import { BotDatabase } from '../infrastructure/bot-database';
import { readUsage, usageConfig } from '../infrastructure/cloudflare-usage';
import { SqlViewing } from '../infrastructure/sql-viewing';
import { SqlNewEpisodes } from '../infrastructure/sql-new-episodes';
import { SqlRadar } from '../infrastructure/sql-radar';
import { SqlSagas } from '../infrastructure/sql-sagas';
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
  private readonly report?: SheetReport;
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
    const viewing = new SqlViewing(ctx.storage.sql);
    this.bot = configuredBot(environment, database, this.jobs, {
      inventory: savedInventory(ctx.storage.sql),
      plexAddress: savedInventory(ctx.storage.sql, 'plex-address'),
      recap: {
        store: new SqlRecap(ctx.storage.sql, database),
        schedule: () => this.jobs.schedule('recap', Date.now()),
      },
      statistics: {
        store: viewing,
        schedule: () => this.jobs.schedule('statistics', Date.now()),
      },
      radar: {
        store: new SqlRadar(ctx.storage.sql),
        schedule: () => this.jobs.schedule('radar', Date.now()),
      },
      newEpisodes: {
        store: new SqlNewEpisodes(ctx.storage.sql),
        schedule: () => this.jobs.schedule('new-episodes', Date.now()),
      },
      sagas: {
        store: new SqlSagas(ctx.storage.sql),
        schedule: () => this.jobs.schedule('sagas', Date.now()),
      },
    });
    if (process.env.GOOGLE_SPREADSHEET_ID?.trim()) {
      // Le librerie Google sono metà del codice: si caricano solo quando serve il report.
      this.report = new SheetReport(
        database,
        async () => {
          const { createDocument } = await import('../infrastructure/google-document.js');
          return createDocument();
        },
        () => viewing.summary
      );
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
        await this.scheduleNotices();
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
      const ok = Boolean(await this.report?.copyAll());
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
      await withSafeErrors(async () => {
        // Un ripristino può riportare in elenco un lavoro che questa versione non ha più.
        await this.work[job]?.();
        await this.scheduleNotices();
      });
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
    notices: () => this.bot.deliverNotices(),
    plex: () => this.bot.refreshPlex(),
    arrivals: () => this.bot.announceArrivals(),
    // Controlla anche i consumi: una sveglia in più userebbe altra quota.
    'plex-check': async () => {
      await this.jobs.schedule('plex-check', Date.now() + PLEX_CHECK_MS);
      // Prima Plex: ogni controllo manda anche gli avvisi in sospeso, che devono essere ancora veri.
      if (await this.guard.checkPlex()) {
        await this.jobs.schedule('plex', Date.now());
      }
      await this.guard.checkUsage();
      await this.bot.statistics?.sample();
    },
    series: async () => {
      if (await this.bot.recoverSeries(this.round)) {
        await this.jobs.schedule('series', Date.now());
      }
    },
    'sheets-copy': async () => {
      await this.report?.copyChanges();
    },
    'sheets-check': async () => {
      if (this.report) {
        this.guard.sheetsCopied(await this.report.copyAll());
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
    'new-episodes': async () => {
      const wait = await this.bot.newEpisodes?.run();
      if (wait !== undefined) {
        await this.jobs.schedule('new-episodes', Date.now() + wait);
      }
    },
    sagas: async () => {
      const wait = await this.bot.sagas?.run();
      if (wait !== undefined) {
        await this.jobs.schedule('sagas', Date.now() + wait);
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

  /** Il giro dei 30 minuti, un'esecuzione per lavoro. */
  private async scheduleRound(): Promise<void> {
    this.round = newSeriesRound();
    const now = Date.now();
    await this.jobs.schedule('plex', now);
    await this.jobs.schedule('series', now + 1);
    await this.jobs.schedule('sheets-check', now + 2);
    if (this.bot.plexReachable || this.usage) {
      // Da qui si ripete da solo; il giro lo rimette in moto se si fosse interrotto. Precede il
      // controllo generale, che manda anche gli avvisi su Plex in sospeso.
      await this.jobs.schedule('plex-check', now + 3);
    }
    await this.jobs.schedule('guard', now + 4);
    if (this.bot.recap?.due()) {
      await this.jobs.schedule('recap', now + 5);
    }
    if (this.bot.statistics?.due()) {
      await this.jobs.schedule('statistics', now + 6);
    }
    if (this.bot.radar?.due()) {
      await this.jobs.schedule('radar', now + 7);
    }
    if (this.bot.newEpisodes?.due()) {
      await this.jobs.schedule('new-episodes', now + 9);
    }
    if (this.bot.sagas?.due()) {
      await this.jobs.schedule('sagas', now + 10);
    }
    // Dopo la rilettura della libreria.
    await this.jobs.schedule('arrivals', now + 8);
  }

  /**
   * Il report ha una sua esecuzione: chi usa il bot non lo aspetta e non ne paga la CPU. I dieci
   * secondi raccolgono più tocchi in una sola scrittura; Google accetta 60 letture al minuto.
   */
  private async scheduleCopy(): Promise<void> {
    if (this.report && this.database.hasChanges()) {
      await this.jobs.schedule('sheets-copy', Date.now() + 10_000);
    }
  }

  /** Chi aspetta lo stesso titolo lo sa subito, anche se per un'esecuzione sono in troppi. */
  private async scheduleNotices(): Promise<void> {
    try {
      const due = await this.bot.nextNotice();
      if (due !== undefined) {
        await this.jobs.schedule('notices', Math.max(due, Date.now()));
      }
    } catch (error) {
      // Il messaggio è già stato gestito: farlo ripetere a Telegram non serve.
      console.error('Notices not scheduled', safeError(error));
    }
  }

  private measure(operation: string): void {
    console.log(JSON.stringify({ operation, cold: this.cold }));
    this.cold = false;
  }
}
