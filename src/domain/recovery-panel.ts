export interface RecoveryPanelReference {
  chatId: string;
  messageId: number;
}

export interface RecoveryPanelStore {
  read(): Promise<RecoveryPanelReference | undefined>;
  write(reference: RecoveryPanelReference): Promise<void>;
}

export const parseRecoveryPanelReference = (
  row: Record<string, unknown>
): RecoveryPanelReference | undefined => {
  const chatId = String(row.chat_id ?? '');
  const rawMessageId = String(row.message_id ?? '');
  if (!chatId && !rawMessageId) {
    return undefined;
  }
  const messageId = Number(rawMessageId);
  if (
    !/^-?\d+$/.test(chatId) ||
    !Number.isSafeInteger(Number(chatId)) ||
    Number(chatId) === 0 ||
    !/^\d+$/.test(rawMessageId) ||
    !Number.isSafeInteger(messageId) ||
    messageId <= 0
  ) {
    throw new Error('Invalid recovery panel reference');
  }
  return { chatId, messageId };
};
