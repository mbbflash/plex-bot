import type { Message } from 'grammy/types';
import { sendCredits } from '../credits';
import { withDefaultDependencies } from '../dependencies';
import * as template from '../templates';
import type { HandlerDependencies, ResolvedDependencies } from '../types';
import { handleLimitsCommand } from './limits-command-handler';
import { handleRadarCommand } from './radar-handler';
import { handleRecoveryCommand } from './recovery-command-handler';
import { handleStatisticsCommand } from './statistics-handler';
import { handleResendCommand } from './resend-command-handler';
import { handleAskCommand, handleAskMessage } from '../ask';
import { homeRow, say } from '../ask/screen';

interface MessageHandlerDependencies extends HandlerDependencies {
  statusProgressDelayMs?: number;
}

type Dependencies = MessageHandlerDependencies & ResolvedDependencies;

const STATUS_PROGRESS_DELAY_MS = 1_500;

/** Riconosce un comando Telegram anche quando contiene il suffisso @nome_bot. */
const isCommand = (text: string, command: string): boolean =>
  new RegExp(`^/${command}(?:@\\w+)?(?:\\s|$)`, 'i').test(text);

const progressDelay = (delayMs: number) => {
  let timeout: ReturnType<typeof setTimeout>;
  return {
    promise: new Promise<void>((resolve) => {
      timeout = setTimeout(resolve, delayMs);
    }),
    cancel: () => clearTimeout(timeout),
  };
};

const sendServerStatus = async (message: Message, dependencies: Dependencies): Promise<void> => {
  const status = dependencies.plexStatus.check();
  const delay = progressDelay(dependencies.statusProgressDelayMs ?? STATUS_PROGRESS_DELAY_MS);
  try {
    const fastResult = await Promise.race([
      status.then((result) => ({ result })),
      delay.promise.then(() => undefined),
    ]);
    if (fastResult) {
      await dependencies.api.sendMessage(
        message.chat.id,
        template.serverStatus[fastResult.result]()
      );
      return;
    }
    const progress = await dependencies.api.sendMessage(
      message.chat.id,
      template.serverStatusProgress()
    );
    const result = await status;
    await dependencies.api.editMessageText(
      message.chat.id,
      progress.message_id,
      template.serverStatus[result]()
    );
  } finally {
    delay.cancel();
  }
};

const answerInPrivate = (message: Message, { api }: Dependencies): Promise<unknown> =>
  api.sendMessage(message.chat.id, template.privateOnly);

/** Ogni comando, anche futuro, viene gestito prima delle risposte ai prompt. */
const dispatchCommand = async (message: Message, dependencies: Dependencies): Promise<boolean> => {
  const text = message.text ?? '';
  if (
    (await handleRecoveryCommand(message, dependencies)) ||
    (await handleLimitsCommand(message, dependencies)) ||
    (await handleStatisticsCommand(message, dependencies)) ||
    (await handleRadarCommand(message, dependencies)) ||
    (await handleResendCommand(message, dependencies))
  ) {
    return true;
  }
  if (!/^\/\w+(?:@\w+)?(?:\s|$)/.test(text)) {
    return false;
  }
  if (isCommand(text, 'matflixstatus')) {
    await sendServerStatus(message, dependencies);
  } else if (isCommand(text, 'credits') || isCommand(text, 'about')) {
    // `/about` è il nome di prima: funziona ancora, ma non è più nel menu.
    await sendCredits(message, dependencies);
  } else if (dependencies.donationUrl && isCommand(text, 'dona')) {
    await dependencies.api.sendMessage(message.chat.id, template.donate(), {
      link_preview_options: { is_disabled: true },
      parse_mode: 'MarkdownV2',
      reply_markup: {
        inline_keyboard: [[{ text: 'PayPal', url: dependencies.donationUrl }]],
      },
    });
  } else if (message.chat.type === 'private') {
    await say(
      dependencies,
      { chat: message.chat.id },
      { pieces: [template.unknownCommand], keyboard: [homeRow()] }
    );
  } else {
    await answerInPrivate(message, dependencies);
  }
  return true;
};

/** Compone l'handler mantenendo iniettate tutte le dipendenze esterne. */
export const createMessageHandler = (handlerDependencies: MessageHandlerDependencies) => {
  const dependencies = withDefaultDependencies(handlerDependencies);

  return async (message: Message): Promise<void> => {
    if (
      (await handleAskCommand(message, dependencies)) ||
      (await dispatchCommand(message, dependencies)) ||
      (await handleAskMessage(message, dependencies))
    ) {
      return;
    }
    // In un gruppo gli altri messaggi non sono per il bot.
    if (message.reply_to_message?.from?.is_bot) {
      await answerInPrivate(message, dependencies);
    }
  };
};
