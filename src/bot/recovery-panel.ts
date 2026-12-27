import type { InlineKeyboardMarkup } from 'grammy/types';
import type { RecoveryState } from '../domain/recovery-control';
import type { RecoveryPanelReference, RecoveryPanelStore } from '../domain/recovery-panel';
import type { TelegramApi } from './types';
import { RecoveryPanelFailure } from './recovery-panel-error';
import { boldHeadline, isMessageNotModified } from './telegram-messages';

export const recoveryPanelContent = (mode: RecoveryState['mode'], warning?: string) => {
  const fast = mode === 'fast';
  const text = [
    '⚙️ Controllo recupero schede',
    '',
    fast ? '⚡ Modalità rapida attiva' : '🟢 Modalità normale',
    fast ? 'Recupero circa ogni 30 secondi.' : 'Controllo ogni 30 minuti.',
    '',
    fast
      ? 'Ritorno automatico ai 30 minuti quando non resta lavoro recuperabile.'
      : 'Avvia la modalità rapida per recuperare le schede rimaste incomplete. Al termine torna automaticamente alla modalità normale.',
    ...(warning ? ['', warning] : []),
  ].join('\n');
  const reply_markup: InlineKeyboardMarkup = {
    inline_keyboard: [
      [
        {
          text: fast ? '⏹ Ferma verifica rapida' : '▶️ Avvia verifica rapida',
          callback_data: fast ? 'recovery-panel:stop' : 'recovery-panel:start',
        },
      ],
      [{ text: '🔄 Aggiorna stato', callback_data: 'recovery-panel:refresh' }],
    ],
  };
  return { text, entities: boldHeadline(text), reply_markup };
};

const description = (error: unknown): string =>
  String((error as { description?: unknown } | null)?.description ?? '');

export class RecoveryPanel {
  private canonicalChatId?: string;
  constructor(
    private readonly api: Pick<TelegramApi, 'sendMessage' | 'editMessageText' | 'getChat'>,
    private readonly store: RecoveryPanelStore,
    private readonly chatId: string,
    private readonly readMode: () => Promise<RecoveryState['mode']>
  ) {}

  private async resolveChatId(): Promise<string> {
    if (!this.canonicalChatId) {
      const configured = this.chatId.trim();
      const id = /^-?\d+$/.test(configured)
        ? Number(configured)
        : (await this.run('chat-resolve', () => this.api.getChat(configured))).id;
      if (!Number.isSafeInteger(id) || id === 0) {
        throw new Error('Invalid recovery panel chat reference');
      }
      this.canonicalChatId = String(id);
    }
    return this.canonicalChatId;
  }

  async isConfiguredChat(chatId: string): Promise<boolean> {
    return chatId === (await this.resolveChatId());
  }

  private async checkChat(reference: RecoveryPanelReference): Promise<void> {
    if (!(await this.isConfiguredChat(reference.chatId))) {
      throw new Error('Recovery panel belongs to another chat');
    }
  }

  async isCurrent(chatId: string, messageId: number): Promise<boolean> {
    if (!(await this.isConfiguredChat(chatId))) {
      return false;
    }
    const reference = await this.store.read();
    return reference?.chatId === chatId && reference.messageId === messageId;
  }

  private async edit(
    reference: RecoveryPanelReference,
    mode: RecoveryState['mode'],
    warning?: string
  ): Promise<void> {
    await this.checkChat(reference);
    const { text, ...options } = recoveryPanelContent(mode, warning);
    try {
      await this.api.editMessageText(reference.chatId, reference.messageId, text, options);
    } catch (error) {
      if (!isMessageNotModified(error)) {
        throw error;
      }
    }
  }

  private async publish(mode: RecoveryState['mode'], warning?: string): Promise<void> {
    const { text, entities } = recoveryPanelContent(mode, warning);
    const chatId = await this.resolveChatId();
    const message = await this.run('send', () => this.api.sendMessage(chatId, text, { entities }));
    const reference = { chatId: String(message.chat.id), messageId: message.message_id };
    await this.checkChat(reference);
    await this.run('reference-write', () => this.store.write(reference));
    await this.run('activate', () => this.edit(reference, mode, warning));
  }

  private async run<Result>(stage: string, work: () => Promise<Result>): Promise<Result> {
    try {
      return await work();
    } catch (error) {
      throw new RecoveryPanelFailure(stage, error);
    }
  }

  async sync(mode?: RecoveryState['mode'], warning?: string): Promise<void> {
    const currentMode = mode ?? (await this.run('control-read', this.readMode));
    const reference = await this.run('reference-read', () => this.store.read());
    if (!reference) {
      await this.publish(currentMode, warning);
      return;
    }
    try {
      await this.edit(reference, currentMode, warning);
    } catch (error) {
      if (!/message to edit not found|message_id_invalid/i.test(description(error))) {
        throw new RecoveryPanelFailure('edit', error);
      }
      await this.publish(currentMode, warning);
    }
  }

  /** Verify/synchronize the registered card without creating any new post. */
  async verify(): Promise<RecoveryPanelReference> {
    const reference = await this.store.read();
    if (!reference) {
      throw new Error('Missing recovery panel');
    }
    await this.run('verify-edit', async () => this.edit(reference, await this.readMode()));
    return reference;
  }
}
