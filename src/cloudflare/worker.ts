import { authenticWebhook } from '../domain/webhook-secret';
import type { PlexBotObject } from './bot-object';
import { maintenancePath, type MaintenanceReport, type MaintenanceRequest } from './maintenance';

export { PlexBotObject } from './bot-object';

type BotStub = Pick<PlexBotObject, 'update' | 'recover' | 'maintain' | 'restart' | 'resume'>;
interface BotNamespace {
  idFromName(name: string): unknown;
  get(id: unknown): BotStub;
}
interface Env {
  BOT: { jurisdiction(name: 'eu'): BotNamespace };
  TELEGRAM_WEBHOOK_SECRET?: string;
  /** Esiste solo mentre il comando di manutenzione lavora: di norma l'accesso è chiuso. */
  MAINTENANCE_SECRET?: string;
  /** Presente finché un altro server risponde al posto di questo bot. */
  BOT_STANDBY?: string;
}

/** Il bot e i suoi dati stanno solo nell'Unione Europea. Cambiarlo creerebbe un database vuoto. */
const bot = (env: Env): BotStub => {
  const european = env.BOT.jurisdiction('eu');
  return european.get(european.idFromName('bot'));
};

const refused = () => Response.json({ ok: false }, { status: 401 });

const answer = (report: MaintenanceReport) =>
  Response.json(report, { status: report.ok ? 200 : 409 });

const maintain = async (request: MaintenanceRequest, env: Env): Promise<Response> => {
  const { report, restart } = await bot(env).maintain(request);
  if (restart) {
    // L'istanza si chiude interrompendo la chiamata: l'errore è l'esito atteso.
    await bot(env)
      .restart()
      .catch(() => {});
    const resumed = await bot(env).resume();
    return answer({ ...resumed.report, ...report, rows: resumed.report.rows });
  }
  return answer(report);
};

/** Ingresso pubblico: controlla il segreto e consegna l'update al bot, senza leggerlo. */
export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const headers = Object.fromEntries(request.headers);
    const maintenance = new URL(request.url).pathname === maintenancePath;
    const secret = maintenance ? env.MAINTENANCE_SECRET : env.TELEGRAM_WEBHOOK_SECRET;
    if (request.method !== 'POST' || !authenticWebhook(headers, secret)) {
      return refused();
    }
    if (maintenance) {
      return maintain((await request.json()) as MaintenanceRequest, env);
    }
    if (env.BOT_STANDBY) {
      // Un errore fa conservare l'aggiornamento a Telegram, che lo riconsegna più tardi.
      return Response.json({ ok: false }, { status: 503 });
    }
    await bot(env).update(await request.text());
    return Response.json({ ok: true });
  },
  async scheduled(_event: unknown, env: Env): Promise<void> {
    if (!env.BOT_STANDBY) {
      await bot(env).recover();
    }
  },
};
