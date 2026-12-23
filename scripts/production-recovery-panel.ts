import { Bot } from 'grammy';
import type { TableDocument } from '../src/infrastructure/table-document';
import { SheetRecoveryPanelStore } from '../src/infrastructure/sheet-recovery-panel';
import { SheetRecoveryStateStore } from '../src/infrastructure/sheet-recovery-control';
import { RecoveryPanel } from '../src/bot/recovery-panel';
import { RecoveryPanelFailure } from '../src/bot/recovery-panel-error';

export const productionRecoveryPanel = (doc: TableDocument, env: Record<string, string>) => {
  try {
    return new RecoveryPanel(
      new Bot(env.TELEGRAM_BOT_TOKEN).api,
      new SheetRecoveryPanelStore(doc),
      env.TELEGRAM_LOG_CHANNEL_ID,
      async () => (await new SheetRecoveryStateStore(doc).read()).mode
    );
  } catch (error) {
    throw new RecoveryPanelFailure('client', error);
  }
};

export const verifyRecoveryPanel = async (
  doc: TableDocument,
  env: Record<string, string>,
  allowedUpdates?: string[]
) => {
  if (allowedUpdates && !allowedUpdates.includes('callback_query')) {
    throw new Error('Webhook excludes recovery panel callbacks');
  }
  const reference = await productionRecoveryPanel(doc, env).verify();
  console.log(JSON.stringify({ recoveryPanelVerified: true, panelMessageId: reference.messageId }));
};
