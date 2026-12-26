import type { WebhookInfo } from 'grammy/types';
import { logCallbackFailure } from '../bot/callback-feedback';
import { isClosed, type RequestRecord } from '../domain/request';
import type { ContentIssue, TvNotification } from '../domain/tv-state';
import { serializeBotUpdate } from '../domain/serial-queue';
import type { SqlDatabase, BotDatabase } from '../infrastructure/bot-database';
import { sealBackup } from './backup-file';
import type { Usage } from '../domain/free-limits';
import { savedTables } from './maintenance';
import { UsageWatch } from './usage-watch';
import { Watch } from './watch';
import { callWatchdog, type WatchdogConfig, type WatchdogMessage } from './watchdog';

const DAY_MS = 86_400_000;
/** Le 2 UTC: le 3 in Italia d'inverno, le 4 d'estate. */
const NIGHT_MS = 2 * 3_600_000;
const RECENT_MS = 35 * 60_000;
const MAX_ATTEMPTS = 5;

interface GuardOptions {
  sql: SqlDatabase;
  database: BotDatabase;
  /** Scrive nel canale di chi gestisce il bot. */
  tell: (text: string) => Promise<unknown>;
  webhook: () => Promise<Pick<WebhookInfo, 'url' | 'last_error_date' | 'pending_update_count'>>;
  /** Assente quando Plex non è configurato. */
  plexReachable?: () => Promise<boolean>;
  /** Assente senza il token per leggere i consumi. */
  usage?: () => Promise<Usage>;
  watchdog?: WatchdogConfig;
  now?: () => number;
  fetcher?: typeof fetch;
}

/** Una riga illeggibile non deve nascondere i problemi delle altre. */
const parsed = <Value>(payload: string): Partial<Value> => {
  try {
    return (JSON.parse(payload) ?? {}) as Partial<Value>;
  } catch {
    return {};
  }
};

/** La prima notte dopo l'ultimo backup; senza backup precedenti è già il momento. */
export const nextNight = (last: number): number =>
  last ? Math.floor((last - NIGHT_MS) / DAY_MS) * DAY_MS + NIGHT_MS + DAY_MS : 0;

/** Un backup a notte e un controllo ogni 30 minuti; i problemi si dicono una volta sola. */
export class Guard {
  private readonly watch: Watch;
  private readonly usageWatch: UsageWatch;
  private readonly now: () => number;

  constructor(private readonly options: GuardOptions) {
    this.now = options.now ?? Date.now;
    this.watch = new Watch(options.sql, this.now);
    this.usageWatch = new UsageWatch(options.sql);
    options.sql.exec('CREATE TABLE IF NOT EXISTS bot_marks (name TEXT PRIMARY KEY, at INTEGER)');
  }

  sheetsCopied(ok: boolean): void {
    this.watch.observe('sheets', !ok);
  }

  /** Non lancia mai: un controllo che non riesce non deve fermare gli altri. */
  async check(): Promise<void> {
    this.watch.observe('telegram', await this.telegramFailing());
    this.watch.observe('delivery', await this.attempt('delivery-check', () => this.undelivered()));
    await this.report();
    if (this.options.watchdog) {
      this.watch.observe(
        'watchdog',
        !(await this.send({ kind: 'heartbeat', problems: this.watch.untold() }))
      );
    }
  }

  /** Una sola chiamata, ogni 5 minuti. `true` se Plex è appena tornato raggiungibile. */
  async checkPlex(): Promise<boolean> {
    const back = this.watch.observe('plex', await this.plexMissing());
    await this.report();
    return back;
  }

  /** Una sola chiamata, ogni 5 minuti: un consumo che sale di colpo va visto prima che finisca. */
  async checkUsage(): Promise<void> {
    const { usage, tell } = this.options;
    if (!usage) {
      return;
    }
    const current = await this.attempt('usage-check', usage);
    this.watch.observe('usage', !current);
    const news = current && this.usageWatch.news(current, this.now());
    if (news) {
      // Senza conferma si riprova al controllo successivo.
      await this.attempt('usage-alert', async () => {
        await tell(news.text);
        news.confirm();
      });
    }
    await this.report();
  }

  backupDue(): boolean {
    const [mark] = this.options.sql
      .exec("SELECT at FROM bot_marks WHERE name = 'backup'")
      .toArray();
    return Boolean(this.options.watchdog) && this.now() >= nextNight(Number(mark?.at ?? 0));
  }

  /** `undefined` quando i backup non sono configurati. */
  async backup(): Promise<boolean | undefined> {
    const { watchdog, database, sql } = this.options;
    if (!watchdog) {
      return undefined;
    }
    const content = await this.attempt('backup', async () =>
      // In coda con gli aggiornamenti: le tabelle devono appartenere allo stesso momento.
      sealBackup(
        await serializeBotUpdate(() => savedTables(database)),
        watchdog.publicKey,
        this.now()
      )
    );
    const ok = content !== undefined && (await this.send({ kind: 'backup', content }));
    if (ok) {
      sql.exec("INSERT OR REPLACE INTO bot_marks (name, at) VALUES ('backup', ?)", this.now());
    }
    this.watch.observe('backup', !ok);
    return ok;
  }

  /** Se il canale non risponde, si riprova al controllo successivo. */
  private async report(): Promise<void> {
    const message = this.watch.message();
    if (message) {
      await this.attempt('alert', async () => {
        await this.options.tell(message);
        this.watch.confirm();
      });
    }
  }

  private async send(message: WatchdogMessage): Promise<boolean> {
    const { watchdog, fetcher } = this.options;
    return Boolean(
      await this.attempt(`watchdog-${message.kind}`, async () => {
        await callWatchdog(watchdog!, message, fetcher);
        return true;
      })
    );
  }

  private async attempt<Value>(
    stage: string,
    work: () => Promise<Value>
  ): Promise<Value | undefined> {
    try {
      return await work();
    } catch (error) {
      logCallbackFailure(stage, error);
      return undefined;
    }
  }

  /** Un errore passeggero già recuperato non conta: devono esserci messaggi fermi. */
  private telegramFailing(): Promise<boolean | undefined> {
    return this.attempt('webhook-check', async () => {
      const { url, last_error_date, pending_update_count } = await this.options.webhook();
      const recent = (last_error_date ?? 0) * 1_000 > this.now() - RECENT_MS;
      return !url || (recent && pending_update_count > 0);
    });
  }

  private async plexMissing(): Promise<boolean | undefined> {
    const { plexReachable } = this.options;
    const up = plexReachable && (await this.attempt('plex-check', plexReachable));
    return up === undefined ? undefined : !up;
  }

  private async undelivered(): Promise<boolean> {
    const { database } = this.options;
    const rows = async (name: Parameters<BotDatabase['read']>[0]) =>
      (await database.read(name)).map(({ data }) => data);
    const requests = await rows('requests');
    if (
      requests.some(
        (row) =>
          row.delivery_status === 'failed' &&
          !isClosed({ status: (row.status ?? '') as RequestRecord['status'] })
      )
    ) {
      return true;
    }
    const issues = await rows('content_issues');
    if (
      issues.some(({ payload }) => {
        const issue = parsed<ContentIssue>(payload);
        return (
          Boolean(issue.deliveryFailed) && !['resolved', 'denied'].includes(issue.status ?? '')
        );
      })
    ) {
      return true;
    }
    // Chi ha bloccato il bot fallisce al primo tentativo e non è un guasto.
    const archive = await rows('notification_archive');
    return archive.some(({ payload }) => {
      if (!payload?.includes('"failed":true')) {
        return false;
      }
      const event = parsed<TvNotification>(payload);
      return (event.attempts ?? 0) >= MAX_ATTEMPTS && (event.retryAt ?? 0) > this.now() - DAY_MS;
    });
  }
}
