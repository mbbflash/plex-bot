import { Bot } from 'grammy';
import type { GoogleSpreadsheet } from 'google-spreadsheet';
import { SheetRecoveryPanelStore } from '../src/infrastructure/sheet-recovery-panel';
import { SheetRecoveryStateStore } from '../src/infrastructure/sheet-recovery-control';
import { RecoveryPanel } from '../src/bot/recovery-panel';

export const productionRecoveryPanel = (doc: GoogleSpreadsheet, env: Record<string, string>) =>
  new RecoveryPanel(
    new Bot(env.TELEGRAM_BOT_TOKEN).api,
    new SheetRecoveryPanelStore(doc),
    env.TELEGRAM_LOG_CHANNEL_ID,
    async () => (await new SheetRecoveryStateStore(doc).read()).mode
  );

export const verifyRecoveryPanel = async (
  doc: GoogleSpreadsheet,
  env: Record<string, string>,
  allowedUpdates?: string[]
) => {
  if (allowedUpdates && !allowedUpdates.includes('callback_query')) {
    throw new Error('Webhook excludes recovery panel callbacks');
  }
  const reference = await productionRecoveryPanel(doc, env).verify();
  console.log(JSON.stringify({ recoveryPanelVerified: true, panelMessageId: reference.messageId }));
};
