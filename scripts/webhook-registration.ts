import type { Api } from 'grammy';
import { assert, aws } from './aws-cli';
import type { Stacks } from './production-contracts';

type WebhookApi = Pick<Api, 'getWebhookInfo' | 'setWebhook'>;
const requiredUpdates = ['channel_post', 'callback_query'] as const;

/** Indirizzo pubblicato dallo stack, l'unico a cui si può affidare il segreto. */
export const productionEndpoint = (): string => {
  const [stack] = aws<Stacks>(
    'cloudformation',
    'describe-stacks',
    '--stack-name',
    'plex-bot-prod'
  ).Stacks;
  const endpoint = stack.Outputs.find(({ OutputKey }) => OutputKey === 'ServiceEndpoint');
  assert(endpoint?.OutputValue, 'Missing API endpoint');
  return endpoint.OutputValue;
};

/** Chi ha solo il token del bot può cambiare l'indirizzo su Telegram, ma non quello dello stack. */
export const assertOwnWebhook = (url: string, endpoint: string): void =>
  assert(
    url.replace(/\/$/, '') === endpoint.replace(/\/$/, ''),
    'Telegram points to a different address than the deployed API; check who changed it'
  );

/** setWebhook sostituisce tutta la configurazione: ogni valore già presente va ripetuto. */
export const registerWebhook = async (
  api: WebhookApi,
  secret: string,
  endpoint: string
): Promise<void> => {
  const webhook = await api.getWebhookInfo();
  if (!webhook.url) {
    throw new Error('Telegram has no webhook URL; register the API Gateway endpoint first.');
  }
  assertOwnWebhook(webhook.url, endpoint);
  await api.setWebhook(webhook.url, {
    secret_token: secret,
    max_connections: webhook.max_connections,
    ...(webhook.allowed_updates
      ? { allowed_updates: [...new Set([...webhook.allowed_updates, ...requiredUpdates])] }
      : {}),
  });
};
