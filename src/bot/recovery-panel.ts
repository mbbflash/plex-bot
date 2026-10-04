import type { InlineKeyboardMarkup } from 'grammy/types';
import type { RecoveryState } from '../domain/recovery-control';
import type { RecoveryPanelReference, RecoveryPanelStore } from '../domain/recovery-panel';
import type { TelegramApi } from './types';
import { RecoveryPanelFailure } from './recovery-panel-error';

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
  return { text, reply_markup };
};

const description = (error: unknown): string =>
  String((error as { description?: unknown } | null)?.description ?? '');

export class RecoveryPanel {
  constructor(
    private readonly api: Pick<TelegramApi, 'sendMessage' | 'editMessageText'>,
    private readonly store: RecoveryPanelStore,
    private readonly chatId: string,
    private readonly readMode: () => Promise<RecoveryState['mode']>
  ) {}

  private checkChat(reference: RecoveryPanelReference): void {
    if (reference.chatId !== this.chatId) {
      throw new Error('Recovery panel belongs to another chat');
    }
  }

  async isCurrent(chatId: string, messageId: number): Promise<boolean> {
    if (chatId !== this.chatId) {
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
    this.checkChat(reference);
    const { text, reply_markup } = recoveryPanelContent(mode, warning);
    try {
      await this.api.editMessageText(reference.chatId, reference.messageId, text, { reply_markup });
    } catch (error) {
      if (!/message is not modified/i.test(description(error))) {
        throw error;
      }
    }
  }

  private async publish(mode: RecoveryState['mode'], warning?: string): Promise<void> {
    const { text } = recoveryPanelContent(mode, warning);
    const message = await this.run('send', () => this.api.sendMessage(this.chatId, text));
    const reference = { chatId: this.chatId, messageId: message.message_id };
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
