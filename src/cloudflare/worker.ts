import { authenticWebhook } from '../domain/webhook-secret';
import type { PlexBotObject } from './bot-object';

export { PlexBotObject } from './bot-object';

interface Env {
  BOT: {
    idFromName(name: string): unknown;
    get(id: unknown, options?: { locationHint: string }): Pick<PlexBotObject, 'update' | 'recover'>;
  };
  TELEGRAM_WEBHOOK_SECRET?: string;
}

const bot = (env: Env) => env.BOT.get(env.BOT.idFromName('bot'), { locationHint: 'weur' });

/** Ingresso pubblico: controlla il segreto di Telegram e consegna l'update al bot, senza leggerlo. */
export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const headers = Object.fromEntries(request.headers);
    if (request.method !== 'POST' || !authenticWebhook(headers, env.TELEGRAM_WEBHOOK_SECRET)) {
      return Response.json({ ok: false }, { status: 401 });
    }
    await bot(env).update(await request.text());
    return Response.json({ ok: true });
  },
  async scheduled(_event: unknown, env: Env): Promise<void> {
    await bot(env).recover();
  },
};
