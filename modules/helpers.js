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

// Canonical request states and their labels.
// Empty status = new request.
const statusLabels = {
  '': '📨 Nuova',
  attesa: '⏸ In attesa',
  completata: '✅ Completata',
  declinata: '❌ Declinata',
};

const closedStatuses = ['completata', 'declinata'];

// Map a status value to its human-readable label.
const statusLabel = (status) => statusLabels[status || ''] || statusLabels[''];

// A request is closed when its final outcome has been recorded.
const isClosed = (row) => closedStatuses.includes(row.status);

// Format a user's rows into the /richieste message body:
// open requests first, then closed, newest first within each group.
const formatRequestList = (rows) => {
  const sorted = [...rows].sort((a, b) => {
    if (isClosed(a) !== isClosed(b)) {
      return isClosed(a) ? 1 : -1;
    }
    return moment(b.timestamp, time_format).valueOf() - moment(a.timestamp, time_format).valueOf();
  });
  return sorted
    .map((r) => `${statusLabel(r.status)} ${r.id} — ${moment(r.timestamp, time_format).fromNow()}`)
    .join('\n');
};

// Export helper modules
module.exports = {
  rowBuilder,
  statusLabel,
  isClosed,
  formatRequestList,
};
