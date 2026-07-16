/**
 * Serverless bot on AWS Lambda
 * Set Webhook: https://api.telegram.org/bot7060640707:AAFfkWS-U-dQEeIQpa6i6WdS5ILobDzp1j0/setWebhook?url=https://6ungk56d9d.execute-api.eu-central-1.amazonaws.com/prod/
 * Del Webhook: https://api.telegram.org/bot7060640707:AAFfkWS-U-dQEeIQpa6i6WdS5ILobDzp1j0/deleteWebhook?url=https://6ungk56d9d.execute-api.eu-central-1.amazonaws.com/prod/
 */

process.env.NTBA_FIX_319 = true; // enable promise cancellation
const TelegramBot = require('node-telegram-bot-api');

const { log_channel, polling, timeFormat, token } = require('./runtime-config');
const bot = new TelegramBot(token, { polling });

const nameToImdb = require('name-to-imdb');

const { rowBuilder, statusLabel, formatRequestList } = require('./modules/helpers');

const template = require('./templates');

const moment = require('moment');
moment.locale('it_IT');

const { Sheet } = require('./modules/sheetsapi');
const sheet = new Sheet();

if (bot.options.polling === true) {
  bot.on('message', (message) => {
    handleMessage(message);
  });
  bot.on('callback_query', (query) => {
    handleCallbackQuery(query);
  });
  bot.setMyCommands([
    { command: 'start', description: 'Crea una nuova richiesta per Plex.' },
    { command: 'richieste', description: 'Elenca le tue richieste e il loro stato.' },
  ]);
}

/** Webhook handler. Main entry point of the service */
exports.handler = (event, context, callback) => {
  // Responding "OK" to telegram servers to avoid webhook spam
  callback(null, {
    statusCode: 200,
    headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Credentials': true },
    body: JSON.stringify({ ok: true }),
  });
  const { body } = event;
  const { message, callback_query } = JSON.parse(body);
  if (message) {
    handleMessage(message);
  } else if (callback_query) {
    handleCallbackQuery(callback_query);
  }
};

const handleCallbackQuery = async (query) => {
  bot.answerCallbackQuery(query.id);
  if (query.from.username) {
    const r = rowBuilder(query, log_channel);
    if (query.message.chat.id === +log_channel) {
      // if the callback is from the log channel
      closeRequest(query);
      return;
    }

    try {
      // to delete the message in chat
      bot.deleteMessage(query.message.chat.id, query.message.message_id);
    } catch {
      // The Telegram message may already have been deleted.
    }

    if (query.data === 'retry series') {
      bot.sendMessage(
        query.message.chat.id,
        "Oops! Devo essermi sbagliato 🤔.\n\nPuoi provare a correggere il nome della serie o specificarne l'anno? (scrivimi ora il nome corretto)",
        {
          reply_markup: {
            force_reply: true,
          },
        }
      );
      return;
    } else if (query.data === 'retry movie') {
      bot.sendMessage(
        query.message.chat.id,
        "Oops! Devo essermi sbagliato 🤔.\n\nPuoi provare a correggere il nome del film o specificarne l'anno? (scrivimi ora il nome corretto)",
        {
          reply_markup: {
            force_reply: true,
          },
        }
      );
      return;
    }
    // bot.editMessageReplyMarkup({}, { chat_id: query.message.chat.id, message_id: query.message.message_id });
    const existing = await sheet.getRow(r);
    if (existing) {
      const userList = existing.users.split('&');
      const userId = query.from.id;
      if (userList.includes(userId.toString())) {
        bot.sendMessage(
          query.message.chat.id,
          `Questo contenuto è già stato richiesto ${moment(existing.timestamp, timeFormat).fromNow()}.\nFai già parte della lista di utenti che verranno avvisati quando verrà aggiunto su Plex.`
        );
      } else {
        await sheet.addUser(r, userId);
        if (existing.status === 'attesa') {
          bot.sendMessage(
            query.message.chat.id,
            `Qualcuno ha già richiesto questo contenuto ${moment(existing.timestamp, timeFormat).fromNow()}.\nPurtroppo per adesso non è possibile trovare questo contenuto in rete.\n\nTi notificherò quando sarà disponibile ma potrebbe passare un po' di tempo.`
          );
        } else {
          bot.sendMessage(
            query.message.chat.id,
            `Qualcuno ha già richiesto questo contenuto ${moment(existing.timestamp, timeFormat).fromNow()}.\nAvviserò anche te quando sarà disponibile su Plex. 👍🏻`
          );
        }
        if (existing.msg_id) {
          const total = existing.users.split('&').length + 1;
          bot.editMessageText(
            `Creatore: @${existing.madeby}\nRichiede: ${existing.id}\nUtenti in attesa: ${total}\nStato: ${statusLabel(existing.status)}`,
            {
              chat_id: existing.chat_id,
              message_id: existing.msg_id,
              reply_markup: template.keyBoard.log.reply_markup,
            }
          );
        }
      }
    } else {
      sheet.saveRequest(r);
      bot.sendMessage(query.message.chat.id, template.creation);
      const logMsg = await log(
        `Creatore: @${query.from.username}\nRichiede: imdb.com/title/${query.data}\nUtenti in attesa: 1\nStato: 📨 Nuova`
      );
      const update = { chat_id: logMsg.chat.id, msg_id: logMsg.message_id };
      sheet.updateRequest(r, update);
    }
  } else {
    bot.sendMessage(query.from.id, template.missingName, { parse_mode: 'MarkdownV2' });
  }
};

const handleMessage = async (msg) => {
  /** Message handling */
  // START
  if (/\/start|\/help/.test(msg.text)) {
    bot.sendMessage(msg.chat.id, template.start, {
      parse_mode: 'MarkdownV2',
      reply_markup: {
        one_time_keyboard: true,
        resize_keyboard: true,
        keyboard: [
          [
            { text: 'Film', callback_data: 'movie' },
            { text: 'Serie TV', callback_data: 'series' },
          ],
        ],
      },
    });
    return;
  }
  if (msg.text === 'Film') {
    bot.sendMessage(msg.chat.id, 'Ok, qual è il titolo del film?', {
      reply_markup: {
        force_reply: true,
      },
    });
  } else if (msg.text === 'Serie TV') {
    bot.sendMessage(msg.chat.id, 'Ok, qual è il titolo della serie TV?', {
      reply_markup: {
        force_reply: true,
      },
    });
  } else if (msg.text === 'Non è questo film') {
    bot.sendMessage(
      msg.chat.id,
      "Forse ho sbagliato 🤔. Puoi provare a correggere il nome del film o specificarne l'anno? (scrivimi ora il nome corretto)",
      {
        reply_markup: {
          force_reply: true,
        },
      }
    );
  } else if (msg.text === 'Non è questa serie') {
    bot.sendMessage(
      msg.chat.id,
      "Forse ho sbagliato 🤔. Puoi provare a correggere il nome della serie o specificarne l'anno? (scrivimi ora il nome corretto)",
      {
        reply_markup: {
          force_reply: true,
        },
      }
    );
  } else if ((msg.reply_to_message || {}).text) {
    if (msg.reply_to_message.from.is_bot === false) return;
    if (/serie/.test(msg.reply_to_message.text)) {
      const name = msg.text;
      nameToImdb({ name, type: 'series', providers: ['imdbFind', 'metadata'] }, (err, res) => {
        if (res) {
          bot.sendMessage(msg.chat.id, `Vuoi richiedere questa serie?\nimdb\\.com/title/${res}`, {
            parse_mode: 'MarkdownV2',
            reply_markup: {
              inline_keyboard: [
                [{ text: '✅ Richiedi', callback_data: res }],
                [{ text: '❌ Non cerco questo', callback_data: 'retry series' }],
              ],
            },
          });
        } else {
          bot.sendMessage(
            msg.chat.id,
            "Non mi viene in mente nessuna serie con questo titolo 🤔. Puoi provare a correggere il nome o specificarne l'anno? (scrivimi ora il nome corretto)",
            {
              reply_markup: {
                force_reply: true,
              },
            }
          );
        }
      });
    } else if (/film/.test(msg.reply_to_message.text)) {
      const name = msg.text;
      nameToImdb({ name, type: 'movie', providers: ['imdbFind', 'metadata'] }, (err, res) => {
        if (res) {
          bot.sendMessage(msg.chat.id, `Vuoi richiedere questo film?\nimdb\\.com/title/${res}`, {
            parse_mode: 'MarkdownV2',
            reply_markup: {
              inline_keyboard: [
                [{ text: '✅ Richiedi', callback_data: res }],
                [{ text: '❌ Non cerco questo', callback_data: 'retry movie' }],
              ],
            },
          });
        } else {
          bot.sendMessage(
            msg.chat.id,
            "Non mi viene in mente nessun film con questo titolo 🤔. Puoi provare a correggere il nome o specificarne l'anno? (scrivimi ora il nome corretto)",
            {
              reply_markup: {
                force_reply: true,
              },
            }
          );
        }
      });
    }
  } else if (/\/resend (.+)/i.test(msg.text)) {
    const imdb_id = msg.text.match(/\/resend (.+)/i)[1];
    const found = await sheet.getRow({ id: `imdb.com/title/${imdb_id}` });
    const logMsg = await log(
      `Creatore: @${found.madeby}\nRichiede: ${found.id}\nUtenti in attesa: ${found.users.split('&').length}\nStato: ${statusLabel(found.status)}`
    );
    sheet.updateRequest(
      { id: `imdb.com/title/${imdb_id}` },
      { chat_id: logMsg.chat.id, msg_id: logMsg.message_id }
    );
  } else if (/^\/richieste/i.test(msg.text)) {
    listRequests(msg);
  } else if (/\/dona/i.test(msg.text)) {
    bot.sendMessage(msg.chat.id, template.donate, {
      disable_web_page_preview: true,
      parse_mode: 'MarkdownV2',
      reply_markup: { inline_keyboard: [[{ text: 'PayPal', url: 'paypal.me/matteobusattibei' }]] },
    });
  } else {
    bot.sendMessage(
      msg.chat.id,
      'Non riconosco questo comando. Per avviare una nuova richiesta premi qui:\n\n👉🏻 /start'
    );
  }
};

const log = async (message) => {
  let msg = new Object();
  await bot.sendMessage(log_channel, message, template.keyBoard.log).then((d) => {
    msg = d;
  });
  return msg;
};

const listRequests = async (msg) => {
  const rows = await sheet.getRowsByUser(msg.from.id);
  if (!rows.length) {
    bot.sendMessage(msg.chat.id, template.myRequests.empty);
    return;
  }
  const body = `${template.myRequests.header}\n\n${formatRequestList(rows)}`;
  bot.sendMessage(msg.chat.id, body, { disable_web_page_preview: true });
};

const closeRequest = async (query) => {
  const { text, chat, message_id } = query.message;
  const id = text.match(/imdb\.com\/title\/.+/i)[0];
  const row = await sheet.getRow({ id });
  if (!row) return;
  const chatids = row.users.split('&').map((d) => +d);
  if (query.data === 'stall') {
    // Update the message in the HUB
    const updated = text.replace(/📨 nuova/gi, '⏸ In attesa');
    if (/⏸ in attesa|✅ completata/gi.test(text)) return;
    bot.editMessageText(updated, {
      chat_id: chat.id,
      message_id,
      reply_markup: template.keyBoard.log.reply_markup,
    });
    sheet.updateRequest({ id }, { status: 'attesa' });
  } else if (query.data === 'success') {
    const updated = text.replace(/📨 nuova|⏸ in attesa/gi, '✅ completata');
    if (/✅ completata/gi.test(text)) return;
    // Update the message in the HUB
    bot.editMessageText(updated, {
      chat_id: chat.id,
      message_id,
    });
    // Soft-delete: keep the row as history with a final status.
    sheet.updateRequest({ id }, { status: 'completata' });
  } else if (query.data === 'deny') {
    const updated = text.replace(/📨 nuova|⏸ in attesa/gi, '❌ declinata');
    if (/❌ declinata/gi.test(text)) return;
    // Update the message in the HUB
    bot.editMessageText(updated, {
      chat_id: chat.id,
      message_id,
    });
    // Soft-delete: keep the row as history with a final status.
    sheet.updateRequest({ id }, { status: 'declinata' });
  }
  // Send a message to the requesting users
  const messageBuilders = { stall: template.stall, deny: template.deny };
  const requestStatusUpdate = (messageBuilders[query.data] || template.success)(id);
  chatids.forEach((user_id) => {
    bot.sendMessage(user_id, requestStatusUpdate, { parse_mode: 'MarkdownV2' });
  });
};
