import type { Api } from 'grammy';

type WebhookApi = Pick<Api, 'getWebhookInfo' | 'setWebhook'>;
const requiredUpdates = ['channel_post', 'callback_query'] as const;

/** setWebhook sostituisce tutta la configurazione: ogni valore già presente va ripetuto. */
export const registerWebhook = async (api: WebhookApi, secret: string): Promise<void> => {
  const webhook = await api.getWebhookInfo();
  if (!webhook.url) {
    throw new Error('Telegram has no webhook URL; register the API Gateway endpoint first.');
  }
  await api.setWebhook(webhook.url, {
    secret_token: secret,
    max_connections: webhook.max_connections,
    ...(webhook.allowed_updates
      ? { allowed_updates: [...new Set([...webhook.allowed_updates, ...requiredUpdates])] }
      : {}),
  });
};
