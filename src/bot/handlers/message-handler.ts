import type { Message } from 'grammy/types';
import { parseSeason } from '../../domain/request';
import { extractImdbId, formatItalianImdbUrl } from '../../domain/imdb-identity';
import { findContent, FindContent, ContentType } from '../../infrastructure/imdb';
import { sendCredits } from '../credits';
import { withDefaultDependencies } from '../dependencies';
import { buildRequestHistoryView } from '../request-history';
import { showSeasonCard } from '../series-card';
import { callbacks } from '../series-card-view';
import { searchQuestion, startMenuOptions } from '../start-menu';
import * as template from '../templates';
import type { HandlerDependencies, ResolvedDependencies } from '../types';
import { explainLimits } from '../user-limits';
import { handleLimitsCommand } from './limits-command-handler';
import { handleRadarCommand } from './radar-handler';
import { handleRecoveryCommand } from './recovery-command-handler';
import { handleStatisticsCommand } from './statistics-handler';
import { handleResendCommand } from './resend-command-handler';
import { handleTvReply } from './tv-flow-handler';
import { handleTvAdminReply } from './tv-admin-handler';
import { prepareTvUpdate } from '../tv-planning';
import { handleAskCommand, handleAskMessage } from '../ask';

interface MessageHandlerDependencies extends HandlerDependencies {
  /** Punto di sostituzione usato dai test per evitare chiamate IMDb reali. */
  findContent?: FindContent;
  statusProgressDelayMs?: number;
}

type Dependencies = MessageHandlerDependencies & ResolvedDependencies;

const STATUS_PROGRESS_DELAY_MS = 1_500;

const retryPrompts: Record<ContentType, { confirm: string; retry: string }> = {
  movie: {
    confirm: 'Vuoi richiedere questo film?',
    retry: template.retryPrompt('Non mi viene in mente nessun film con questo titolo 🤔. '),
  },
  series: {
    confirm: 'È questa la serie?',
    retry: template.retryPrompt('Non mi viene in mente nessuna serie con questo titolo 🤔. '),
  },
};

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

const sendMatflixStatus = async (message: Message, dependencies: Dependencies): Promise<void> => {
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
        template.matflixStatus[fastResult.result]
      );
      return;
    }
    const progress = await dependencies.api.sendMessage(
      message.chat.id,
      template.matflixStatusProgress
    );
    const result = await status;
    await dependencies.api.editMessageText(
      message.chat.id,
      progress.message_id,
      template.matflixStatus[result]
    );
  } finally {
    delay.cancel();
  }
};

// La scheda della serie serve solo a identificarla: la scelta avviene nella scheda Plex.
const confirmationOptions = (type: ContentType, imdbId: string) => ({
  reply_markup: {
    inline_keyboard:
      type === 'series'
        ? [
            [{ text: '👍 Sì, è questa', callback_data: callbacks.seriesCard(imdbId) }],
            [{ text: '❌ No, cerca ancora', callback_data: 'retry series' }],
          ]
        : [
            [{ text: '✅ Richiedi', callback_data: `movie:${imdbId}` }],
            [{ text: '❌ Non cerco questo', callback_data: 'retry movie' }],
          ],
  },
});

/** Cerca il contenuto e presenta all'utente un risultato confermabile. */
const sendSearchResult = async (
  message: Message,
  type: ContentType,
  dependencies: Dependencies
): Promise<void> => {
  await dependencies.api.sendMessage(message.chat.id, template.searchProgress);
  const lookup = dependencies.findContent ?? findContent;
  const title = message.text ?? '';
  const result = await lookup(title, type);
  const prompt = retryPrompts[type];
  if (!result) {
    await dependencies.api.sendMessage(message.chat.id, prompt.retry, {
      reply_markup: { force_reply: true },
    });
    return;
  }
  // Opzione A: la disponibilità Plex viene verificata solo alla conferma, non alla ricerca.
  await dependencies.api.sendMessage(
    message.chat.id,
    `${prompt.confirm}\n${formatItalianImdbUrl(result)}`,
    confirmationOptions(type, result)
  );
};

/** Invia la cronologia dell'utente senza esporre dettagli dello storage. */
const listRequests = async (message: Message, dependencies: Dependencies): Promise<void> => {
  if (!message.from) {
    return;
  }
  const view = await buildRequestHistoryView(
    message.from.id,
    { filter: 'active', pageIndex: 0 },
    dependencies
  );
  await dependencies.api.sendMessage(message.chat.id, view.text, {
    reply_markup: view.replyMarkup,
    link_preview_options: { is_disabled: true },
  });
};

/** Deduce il tipo dalla domanda originale del bot, non dal testo libero dell'utente. */
const contentTypeFromReply = (message: Message): ContentType | undefined => {
  const prompt = message.reply_to_message?.text;
  if (!prompt || message.reply_to_message?.from?.is_bot === false) {
    return undefined;
  }
  if (/serie/i.test(prompt)) {
    return 'series';
  }
  return /film/i.test(prompt) ? 'movie' : undefined;
};

const seasonReply = (message: Message): string | undefined => {
  const prompt = message.reply_to_message?.text;
  if (!prompt || message.reply_to_message?.from?.is_bot === false) {
    return undefined;
  }
  // Multilinea: il prompt riproposto dopo un input invalido è preceduto dall'avviso di errore.
  // I prompt legacy possono contenere un riferimento al log, che viene ignorato.
  return /^Quale stagione vuoi richiedere per\s/im.test(prompt) ? extractImdbId(prompt) : undefined;
};

const confirmSeasonReply = async (
  message: Message,
  imdbId: string,
  dependencies: Dependencies
): Promise<void> => {
  const season = parseSeason(message.text ?? '');
  if (season === undefined) {
    await dependencies.api.sendMessage(
      message.chat.id,
      `${template.invalidSeason}\n\n${template.seasonPrompt(imdbId)}`,
      { reply_markup: { force_reply: true } }
    );
    return;
  }
  if (dependencies.tvFlowEnabled && message.from) {
    await prepareTvUpdate(dependencies, {
      user: message.from.id,
      chat: message.chat.id,
      imdb: imdbId,
      season,
    });
  } else {
    await showSeasonCard(dependencies, { chatId: message.chat.id, imdbId, season });
  }
};

const unknownCommand = (message: Message, dependencies: Dependencies): Promise<unknown> =>
  dependencies.api.sendMessage(
    message.chat.id,
    'Non riconosco questo comando. Per avviare una nuova richiesta premi qui:\n\n👉🏻 /start'
  );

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
    await sendMatflixStatus(message, dependencies);
  } else if (isCommand(text, 'credits') || isCommand(text, 'about')) {
    // `/about` è il nome di prima: funziona ancora, ma non è più nel menu.
    await sendCredits(message, dependencies);
  } else if (['start', 'help', 'aiuto'].some((name) => isCommand(text, name))) {
    await dependencies.api.sendMessage(message.chat.id, template.start, startMenuOptions());
  } else if (isCommand(text, 'richieste')) {
    await listRequests(message, dependencies);
  } else if (dependencies.donationUrl && isCommand(text, 'dona')) {
    await dependencies.api.sendMessage(message.chat.id, template.donate(), {
      link_preview_options: { is_disabled: true },
      parse_mode: 'MarkdownV2',
      reply_markup: {
        inline_keyboard: [[{ text: 'PayPal', url: dependencies.donationUrl }]],
      },
    });
  } else {
    await unknownCommand(message, dependencies);
  }
  return true;
};

/** Compone l'handler mantenendo iniettate tutte le dipendenze esterne. */
export const createMessageHandler = (handlerDependencies: MessageHandlerDependencies) => {
  const dependencies = withDefaultDependencies(handlerDependencies);
  const { api } = dependencies;

  const handle = async (message: Message): Promise<void> => {
    const text = message.text ?? '';
    if (
      (await handleAskCommand(message, dependencies)) ||
      (await dispatchCommand(message, dependencies))
    ) {
      return;
    }
    if (
      (await handleTvAdminReply(message, dependencies)) ||
      (await handleTvReply(message, dependencies)) ||
      (await handleAskMessage(message, dependencies))
    ) {
      return;
    }
    if (text === 'Film' || text === 'Serie TV') {
      await api.sendMessage(message.chat.id, searchQuestion(text === 'Film' ? 'movie' : 'series'), {
        reply_markup: { force_reply: true },
      });
      return;
    }
    if (text === 'Non è questo film' || text === 'Non è questa serie') {
      const subject = template.contentSubject[text === 'Non è questo film' ? 'movie' : 'series'];
      await api.sendMessage(
        message.chat.id,
        template.retryPrompt('Forse ho sbagliato 🤔. ', subject),
        { reply_markup: { force_reply: true } }
      );
      return;
    }
    const season = seasonReply(message);
    if (season) {
      await confirmSeasonReply(message, season, dependencies);
      return;
    }
    const replyContentType = contentTypeFromReply(message);
    if (replyContentType) {
      await sendSearchResult(message, replyContentType, dependencies);
      return;
    }
    await unknownCommand(message, dependencies);
  };
  return explainLimits(api, (message: Message) => message.chat.id, handle);
};
