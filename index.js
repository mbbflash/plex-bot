/*--------------------
|  I M P O R T S     |
--------------------*/
/**
 * Serverless bot on AWS Lambda
 * Set Webhook: https://api.telegram.org/bot613290548:AAER2uu65NiJqYcfDKnnwjDFRn1VAc7Ubco/setWebhook?url=https://ko920ephr9.execute-api.eu-central-1.amazonaws.com/dev/
 * Del Webhook: https://api.telegram.org/bot613290548:AAER2uu65NiJqYcfDKnnwjDFRn1VAc7Ubco/deleteWebhook?url=https://ko920ephr9.execute-api.eu-central-1.amazonaws.com/dev/
 */
const TelegramBot = require('node-telegram-bot-api');
const token = {
  prod: '613290548:AAER2uu65NiJqYcfDKnnwjDFRn1VAc7Ubco',
  dev: '1179458679:AAF5zNk41r8jxrK_BL7Tyv8zJHjJXA-ZfFA'
}
const logChannel = '-1001155355812';
// const bot = new TelegramBot(token.prod, { polling: false });
const bot = new TelegramBot(token.dev, { polling: true });
// name to imdb converter
const nameToImdb = require('name-to-imdb');
const sheetModule = require('./sheetModule');
const template = require('./templates');
// moment js date converter
const moment = require('moment');
moment.locale('it_IT');
const timeFormat = 'DD MMMM YYYY @ HH:mm'

/*--------------------
|  H A N D L E R S   |
--------------------*/

/** "200 - OK" Response JSON */
const response = {
  statusCode: 200,
  headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Credentials': true },
  body: JSON.stringify({ ok: true }),
};

if (bot.options.polling) {
  bot.on('message', message => { handleMessage(message) })
  bot.on('callback_query', query => { handleCallbackQuery(query) })
}

/** Webhook handler. Main entry point of the service */
exports.handler = (event, context, callback) => {
  /** Responding "OK" to telegram servers to avoid webhook spam */
  callback(null, response);

  /** Message handling */
  const { body } = event;
  const { message, callback_query } = JSON.parse(body);
  if (message) {
    handleMessage(message)
  } else if (callback_query) {
    handleCallbackQuery(callback_query)
  }
}

const handleCallbackQuery = async query => {
  bot.answerCallbackQuery(query.id)
  if (query.from.username) {
    const r = rowBuilder(query);
    if (query.message.chat.id === +logChannel) {
      closeRequest(query, r);
      return;
    };
    bot.editMessageReplyMarkup({}, { chat_id: query.message.chat.id, message_id: query.message.message_id })
    const existing = await sheetModule.checkExisting(r);
    if (existing) {
      bot.sendMessage(query.message.chat.id, `Qualcuno ha già richiesto questo contenuto ${moment(existing.timestamp, timeFormat).fromNow()}`)
    } else {
      sheetModule.saveRequest(r);
      bot.sendMessage(query.message.chat.id, template.success)
      log(`User: @${query.from.username}\nUserID: ${query.from.id}\nRequest: imdb\.com/title/${query.data}`)
    }
  } else {
    bot.sendMessage(query.from.id, template.missingName, { parse_mode: 'MarkdownV2' })
  }
}

const handleMessage = async message => {
  /** Message handling */
  const msg = message;
  // START
  if (/\/start|\/help/.test(msg.text)) {
    bot.sendMessage(msg.chat.id, template.start, {
      parse_mode: 'MarkdownV2'
    })
    return;
  }
  // FILM
  if (/\/(film|movie)(.+)/i.test(msg.text)) {
    const name = msg.text.match(/\/(film|movie) (.+)/i)[2]
    nameToImdb({ name, type: 'movie' }, (err, res, inf) => {
      if (res) {
        bot.sendMessage(msg.chat.id, `Vuoi richiedere questo film?\nimdb\\.com/title/${res}`,
          { parse_mode: 'MarkdownV2', reply_markup: { inline_keyboard: [[{ text: 'Conferma', callback_data: res }]] } })
      } else {
        bot.sendMessage(msg.chat.id, template.searchFail)
      }
    });
  } else if (/\/(serie|series)(.+)/i.test(msg.text)) {
    const name = msg.text.match(/\/series{0,1} (.+)/i)[1]
    nameToImdb({ name, type: 'series' }, (err, res, inf) => {
      if (res) {
        bot.sendMessage(msg.chat.id, `Vuoi richiedere questa serie?\nimdb\\.com/title/${res}`,
          { parse_mode: 'MarkdownV2', reply_markup: { inline_keyboard: [[{ text: 'Conferma', callback_data: res }]] } })
      } else {
        bot.sendMessage(msg.chat.id, template.searchFail)
      }
    });
  }
}

const log = (message) => {
  bot.sendMessage(logChannel, message, template.keyBoard.log)
}

const rowBuilder = (d) => {
  return {
    id: `imdb.com/title/${d.data}`,
    name: ``,
    season: ``,
    users: `${d.from.username}`,
    timestamp: moment.unix(d.message.date).format(timeFormat)
  }
}

const closeRequest = async (query, request) => {
  const id = query.message.text.match(/imdb\.com\/title\/.+/i)[0];
  const chatid = query.message.text.match(/UserID: (.+)/i)[1]
  if (query.data === 'NO') {
    // Update the message in the HUB
    const updated = `${query.message.text}\n\n⏸ IN ATTESA`
    console.log(template.denied(id))
    bot.editMessageText(updated, {
      chat_id: query.message.chat.id,
      message_id: query.message.message_id,
      reply_markup: template.keyBoard.log.reply_markup,
    });
    // Send a message to the requesting user
    bot.sendMessage(chatid, template.denied(id), { parse_mode: 'MarkdownV2' });
  } else if (query.data === 'OK') {
    sheetModule.deleteRequest({ id });
    // Update the message in the HUB
    const updated = `${query.message.text}\n\n✅ COMPLETATA`
    bot.editMessageText(updated, {
      chat_id: query.message.chat.id,
      message_id: query.message.message_id
    });
    // Send a message to the requesting user
    bot.sendMessage(chatid, template.complete(id), { parse_mode: 'MarkdownV2' });
  }
}
