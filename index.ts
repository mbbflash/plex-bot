/**
 * Serverless bot on AWS Lambda.
 * Manage the Telegram webhook against the API Gateway endpoint:
 * Set: https://api.telegram.org/bot<TOKEN>/setWebhook?url=<API_GATEWAY_URL>
 * Del: https://api.telegram.org/bot<TOKEN>/deleteWebhook?url=<API_GATEWAY_URL>
 */
import { Bot } from 'grammy';
import type { CallbackQuery, Message, Update } from 'grammy/types';
import type { APIGatewayProxyCallback, APIGatewayProxyEvent, Context } from 'aws-lambda';
import nameToImdb from 'name-to-imdb';
import moment from 'moment';

import { log_channel, ok, polling, timeFormat, token } from './runtime-config';
import { rowBuilder, statusLabel, formatRequestList, RequestRecord } from './modules/helpers';
import * as template from './templates';
import { Sheet } from './modules/sheetsapi';

moment.locale('it_IT');

const bot = new Bot(token);
const sheet = new Sheet();

if (polling) {
  bot.catch((err) => console.error(err));
  bot.on('message', (ctx) => {
    void handleMessage(ctx.message);
  });
  bot.on('callback_query', (ctx) => {
    void handleCallbackQuery(ctx.callbackQuery);
  });
  void bot.api.setMyCommands([
    { command: 'start', description: 'Crea una nuova richiesta per Plex.' },
    { command: 'richieste', description: 'Elenca le tue richieste e il loro stato.' },
  ]);
  void bot.start();
}

/** Webhook handler. Main entry point of the service */
export const handler = (
  event: APIGatewayProxyEvent,
  _context: Context,
  callback: APIGatewayProxyCallback
): void => {
  // Responding "OK" to telegram servers to avoid webhook spam
  callback(null, ok);
  const { message, callback_query } = JSON.parse(event.body ?? '{}') as Update;
  if (message) {
    void handleMessage(message);
  } else if (callback_query) {
    void handleCallbackQuery(callback_query);
  }
};

const handleCallbackQuery = async (query: CallbackQuery) => {
  void bot.api.answerCallbackQuery(query.id);
  const message = query.message;
  if (!message) {
    return;
  }
  if (!query.from.username) {
    await bot.api.sendMessage(query.from.id, template.missingName, { parse_mode: 'MarkdownV2' });
    return;
  }
  const r = rowBuilder(query, log_channel);
  if (message.chat.id === +log_channel) {
    // if the callback is from the log channel
    await closeRequest(query);
    return;
  }

  try {
    // to delete the message in chat
    await bot.api.deleteMessage(message.chat.id, message.message_id);
  } catch {
    // The Telegram message may already have been deleted.
  }

  if (query.data === 'retry series' || query.data === 'retry movie') {
    const subject = query.data === 'retry series' ? 'della serie' : 'del film';
    await bot.api.sendMessage(
      message.chat.id,
      `Oops! Devo essermi sbagliato 🤔.\n\nPuoi provare a correggere il nome ${subject} o specificarne l'anno? (scrivimi ora il nome corretto)`,
      { reply_markup: { force_reply: true } }
    );
    return;
  }

  const existing = await sheet.getRow(r);
  if (existing) {
    await joinExistingRequest(query, existing, message.chat.id);
  } else {
    await sheet.saveRequest(r);
    await bot.api.sendMessage(message.chat.id, template.creation);
    const logMsg = await log(
      `Creatore: @${query.from.username}\nRichiede: imdb.com/title/${query.data}\nUtenti in attesa: 1\nStato: 📨 Nuova`
    );
    await sheet.updateRequest(r, {
      chat_id: String(logMsg.chat.id),
      msg_id: String(logMsg.message_id),
    });
  }
};

/** Add the requesting user to an already-tracked request and notify them. */
const joinExistingRequest = async (
  query: CallbackQuery,
  existing: RequestRecord,
  chatId: number
) => {
  const userList = existing.users.split('&');
  const userId = query.from.id;
  const requestedAgo = moment(existing.timestamp, timeFormat).fromNow();
  if (userList.includes(userId.toString())) {
    await bot.api.sendMessage(
      chatId,
      `Questo contenuto è già stato richiesto ${requestedAgo}.\nFai già parte della lista di utenti che verranno avvisati quando verrà aggiunto su Plex.`
    );
    return;
  }
  await sheet.addUser(existing, userId);
  if (existing.status === 'attesa') {
    await bot.api.sendMessage(
      chatId,
      `Qualcuno ha già richiesto questo contenuto ${requestedAgo}.\nPurtroppo per adesso non è possibile trovare questo contenuto in rete.\n\nTi notificherò quando sarà disponibile ma potrebbe passare un po' di tempo.`
    );
  } else {
    await bot.api.sendMessage(
      chatId,
      `Qualcuno ha già richiesto questo contenuto ${requestedAgo}.\nAvviserò anche te quando sarà disponibile su Plex. 👍🏻`
    );
  }
  if (existing.msg_id && existing.chat_id) {
    const total = existing.users.split('&').length + 1;
    await bot.api.editMessageText(
      existing.chat_id,
      Number(existing.msg_id),
      `Creatore: @${existing.madeby}\nRichiede: ${existing.id}\nUtenti in attesa: ${total}\nStato: ${statusLabel(existing.status)}`,
      { reply_markup: template.keyBoard.log.reply_markup }
    );
  }
};

/** Look up a title on IMDb and offer the request/retry inline keyboard. */
const searchContent = (msg: Message, type: 'movie' | 'series') => {
  const prompts = {
    movie: {
      confirm: 'Vuoi richiedere questo film?',
      retry:
        "Non mi viene in mente nessun film con questo titolo 🤔. Puoi provare a correggere il nome o specificarne l'anno? (scrivimi ora il nome corretto)",
    },
    series: {
      confirm: 'Vuoi richiedere questa serie?',
      retry:
        "Non mi viene in mente nessuna serie con questo titolo 🤔. Puoi provare a correggere il nome o specificarne l'anno? (scrivimi ora il nome corretto)",
    },
  }[type];
  const name = msg.text ?? '';
  nameToImdb({ name, type, providers: ['imdbFind', 'metadata'] }, (_err, res) => {
    if (res) {
      void bot.api.sendMessage(msg.chat.id, `${prompts.confirm}\nimdb\\.com/title/${res}`, {
        parse_mode: 'MarkdownV2',
        reply_markup: {
          inline_keyboard: [
            [{ text: '✅ Richiedi', callback_data: res }],
            [{ text: '❌ Non cerco questo', callback_data: `retry ${type}` }],
          ],
        },
      });
    } else {
      void bot.api.sendMessage(msg.chat.id, prompts.retry, {
        reply_markup: { force_reply: true },
      });
    }
  });
};

const askAgain = (chatId: number, subject: string) =>
  bot.api.sendMessage(
    chatId,
    `Forse ho sbagliato 🤔. Puoi provare a correggere il nome ${subject} o specificarne l'anno? (scrivimi ora il nome corretto)`,
    { reply_markup: { force_reply: true } }
  );

const handleMessage = async (msg: Message) => {
  /** Message handling */
  const text = msg.text ?? '';
  // START
  if (/\/start|\/help/.test(text)) {
    await bot.api.sendMessage(msg.chat.id, template.start, {
      parse_mode: 'MarkdownV2',
      reply_markup: {
        one_time_keyboard: true,
        resize_keyboard: true,
        keyboard: [[{ text: 'Film' }, { text: 'Serie TV' }]],
      },
    });
    return;
  }
  if (text === 'Film') {
    await bot.api.sendMessage(msg.chat.id, 'Ok, qual è il titolo del film?', {
      reply_markup: { force_reply: true },
    });
  } else if (text === 'Serie TV') {
    await bot.api.sendMessage(msg.chat.id, 'Ok, qual è il titolo della serie TV?', {
      reply_markup: { force_reply: true },
    });
  } else if (text === 'Non è questo film') {
    await askAgain(msg.chat.id, 'del film');
  } else if (text === 'Non è questa serie') {
    await askAgain(msg.chat.id, 'della serie');
  } else if (msg.reply_to_message?.text) {
    if (msg.reply_to_message.from?.is_bot === false) {
      return;
    }
    if (/serie/.test(msg.reply_to_message.text)) {
      searchContent(msg, 'series');
    } else if (/film/.test(msg.reply_to_message.text)) {
      searchContent(msg, 'movie');
    }
  } else if (/\/resend (.+)/i.test(text)) {
    await resendToLogChannel(text);
  } else if (/^\/richieste/i.test(text)) {
    await listRequests(msg);
  } else if (/\/dona/i.test(text)) {
    await bot.api.sendMessage(msg.chat.id, template.donate, {
      link_preview_options: { is_disabled: true },
      parse_mode: 'MarkdownV2',
      reply_markup: { inline_keyboard: [[{ text: 'PayPal', url: 'https://example.invalid/donazione' }]] },
    });
  } else {
    await bot.api.sendMessage(
      msg.chat.id,
      'Non riconosco questo comando. Per avviare una nuova richiesta premi qui:\n\n👉🏻 /start'
    );
  }
};

/** Re-post an existing request to the log channel and re-link it. */
const resendToLogChannel = async (text: string) => {
  const imdbId = text.match(/\/resend (.+)/i)![1];
  const id = `imdb.com/title/${imdbId}`;
  const found = await sheet.getRow({ id });
  if (!found) {
    return;
  }
  const logMsg = await log(
    `Creatore: @${found.madeby}\nRichiede: ${found.id}\nUtenti in attesa: ${found.users.split('&').length}\nStato: ${statusLabel(found.status)}`
  );
  await sheet.updateRequest(
    { id },
    { chat_id: String(logMsg.chat.id), msg_id: String(logMsg.message_id) }
  );
};

const log = (message: string) => bot.api.sendMessage(log_channel, message, template.keyBoard.log);

const listRequests = async (msg: Message) => {
  if (!msg.from) {
    return;
  }
  const rows = await sheet.getRowsByUser(msg.from.id);
  if (!rows.length) {
    await bot.api.sendMessage(msg.chat.id, template.myRequests.empty);
    return;
  }
  const body = `${template.myRequests.header}\n\n${formatRequestList(rows)}`;
  await bot.api.sendMessage(msg.chat.id, body, { link_preview_options: { is_disabled: true } });
};

const closeRequest = async (query: CallbackQuery) => {
  const message = query.message;
  if (!message || !('text' in message) || !message.text) {
    return;
  }
  const { text, chat, message_id } = message;
  const match = text.match(/imdb\.com\/title\/.+/i);
  if (!match) {
    return;
  }
  const id = match[0];
  const row = await sheet.getRow({ id });
  if (!row) {
    return;
  }
  const chatids = row.users.split('&').map((d) => +d);
  if (query.data === 'stall') {
    // Update the message in the HUB
    const updated = text.replace(/📨 nuova/gi, '⏸ In attesa');
    if (/⏸ in attesa|✅ completata/gi.test(text)) {
      return;
    }
    await bot.api.editMessageText(chat.id, message_id, updated, {
      reply_markup: template.keyBoard.log.reply_markup,
    });
    await sheet.updateRequest({ id }, { status: 'attesa' });
  } else if (query.data === 'success') {
    const updated = text.replace(/📨 nuova|⏸ in attesa/gi, '✅ completata');
    if (/✅ completata/gi.test(text)) {
      return;
    }
    // Update the message in the HUB
    await bot.api.editMessageText(chat.id, message_id, updated);
    // Soft-delete: keep the row as history with a final status.
    await sheet.updateRequest({ id }, { status: 'completata' });
  } else if (query.data === 'deny') {
    const updated = text.replace(/📨 nuova|⏸ in attesa/gi, '❌ declinata');
    if (/❌ declinata/gi.test(text)) {
      return;
    }
    // Update the message in the HUB
    await bot.api.editMessageText(chat.id, message_id, updated);
    // Soft-delete: keep the row as history with a final status.
    await sheet.updateRequest({ id }, { status: 'declinata' });
  }
  // Send a message to the requesting users
  const messageBuilders: Record<string, (id: string) => string> = {
    stall: template.stall,
    deny: template.deny,
  };
  const requestStatusUpdate = (messageBuilders[query.data ?? ''] ?? template.success)(id);
  for (const user_id of chatids) {
    void bot.api.sendMessage(user_id, requestStatusUpdate, { parse_mode: 'MarkdownV2' });
  }
};
