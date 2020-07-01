const moment = require('moment');
const nameToImdb = require('name-to-imdb');
const { time_format } = require('../config');
const { log_channel } = require('../config').dev;

const rowBuilder = (d) => {
  return {
    id: `imdb.com/title/${d.data}`,
    madeby: `${d.from.username}`,
    users: `${d.from.id}`,
    timestamp: moment.unix(d.message.date).format(time_format),
    chat_id: log_channel
  }
}

// Export helper modules
module.exports = {
  rowBuilder,
}
