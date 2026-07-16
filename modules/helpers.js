const moment = require('moment');
const { time_format } = require('../config');

const rowBuilder = (d, logChannel) => {
  return {
    id: `imdb.com/title/${d.data}`,
    madeby: `${d.from.username}`,
    users: `${d.from.id}`,
    timestamp: moment.unix(d.message.date).format(time_format),
    chat_id: logChannel,
  };
};

// Export helper modules
module.exports = {
  rowBuilder,
};
