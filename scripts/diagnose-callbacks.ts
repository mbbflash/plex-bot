import { webhookSecretHeader } from '../src/domain/webhook-secret';
import { aws } from './aws-cli';
import type { LambdaConfiguration, Concurrency } from './production-contracts';
import { assertOwnWebhook, productionEndpoint } from './webhook-registration';

const verifyCallback = async (url: string, botId: number, secret: string) => {
  // No message/chat: this exercises callback routing and expired acknowledgement only.
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', [webhookSecretHeader]: secret },
    body: JSON.stringify({
      update_id: 0,
      callback_query: {
        id: 'diagnostic-invalid-callback',
        chat_instance: 'diagnostic',
        data: 'diagnostic',
        from: { id: botId, is_bot: true, first_name: 'Diagnostics' },
      },
    }),
    redirect: 'error',
    signal: AbortSignal.timeout(20000),
  });
  console.log(JSON.stringify({ callbackSmokeStatus: response.status }));
  if (!response.ok) {
    throw new Error('Callback routing smoke check failed');
  }
};

const main = async () => {
  const config = aws<LambdaConfiguration>(
    'lambda',
    'get-function-configuration',
    '--function-name',
    'plex-bot-prod-bot'
  );
  const concurrency = aws<Concurrency>(
    'lambda',
    'get-function-concurrency',
    '--function-name',
    'plex-bot-prod-bot'
  );
  const token = config.Environment.Variables.TELEGRAM_BOT_TOKEN;
  const response = await fetch(`https://api.telegram.org/bot${token}/getWebhookInfo`, {
    signal: AbortSignal.timeout(15000),
  });
  const body = (await response.json()) as {
    ok: boolean;
    result: {
      url: string;
      allowed_updates?: string[];
      pending_update_count: number;
      last_error_date?: number;
      last_error_message?: string;
    };
  };
  if (!body.ok) {
    throw new Error('Telegram webhook diagnostic failed');
  }
  const webhook = body.result;
  console.log(
    JSON.stringify({
      lambdaState: config.State,
      updateStatus: config.LastUpdateStatus,
      concurrency: concurrency.ReservedConcurrentExecutions,
      webhookConfigured: !!webhook.url,
      callbacksAllowed:
        !webhook.allowed_updates?.length || webhook.allowed_updates.includes('callback_query'),
      pendingUpdates: webhook.pending_update_count,
      lastWebhookErrorAt: webhook.last_error_date
        ? new Date(webhook.last_error_date * 1000).toISOString()
        : undefined,
      webhookHttpError: webhook.last_error_message?.match(/(?:401|403|429|500|502|503|504)/)?.[0],
    })
  );
  reportLogs();
  const endpoint = productionEndpoint();
  assertOwnWebhook(webhook.url, endpoint);
  await verifyCallback(
    endpoint,
    JSON.parse(config.Environment.Variables.TELEGRAM_BOT_INFO_JSON).id,
    config.Environment.Variables.TELEGRAM_WEBHOOK_SECRET ?? ''
  );
};

const reportLogs = () => {
  const logs = aws<{ events: { timestamp: number; message: string }[]; nextToken?: string }>(
    'logs',
    'filter-log-events',
    '--log-group-name',
    '/aws/lambda/plex-bot-prod-bot',
    '--start-time',
    String(Date.now() - 60 * 60 * 1000),
    '--limit',
    '1000'
  );
  const events = logs.events as { timestamp: number; message: string }[];
  const patterns = {
    expiredCallback: /query is too old|query ID is invalid|response timeout expired/i,
    callbackFailure: /callbackFailure/,
    throttled: /Too Many Requests|Throttl|429/,
    timeout: /Task timed out|Status: timeout/,
    handlerError: /BotError|ERROR/,
  };
  // Never publish raw logs, callback payloads, chat IDs, URLs or Lambda environment values.
  console.log(
    JSON.stringify({
      recentLogEvents: events.length,
      moreLogPages: !!logs.nextToken,
      findings: Object.entries(patterns).map(([kind, pattern]) => {
        const matches = events.filter((event) => pattern.test(event.message));
        return {
          kind,
          count: matches.length,
          latestAt: matches.length ? new Date(matches.at(-1)!.timestamp).toISOString() : undefined,
        };
      }),
    })
  );
};

void main().catch(() => {
  console.error(
    'Read-only callback diagnostics failed. Check production AWS read permissions and Telegram connectivity.'
  );
  process.exitCode = 1;
});
