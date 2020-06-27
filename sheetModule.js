/**
 * Read the docs:
 * https://theoephraim.github.io/node-google-spreadsheet/#/
 */
const { GoogleSpreadsheet } = require('google-spreadsheet');
const doc = new GoogleSpreadsheet('1Qxqong-pnXrPPRUTyIKKrdt7joK5JRaP3oqFobGaKLQ')
// momentJS
const moment = require('moment')
moment.locale('it_IT')

async function readTitle() {
  /** Load the movie request database */
  await doc.useServiceAccountAuth(require('./product-dealer-bot-84bd072ff700.json'));
  await doc.loadInfo();
  const sheet = doc.sheetsById['0'];

  const rows = await sheet.getRows();
  if (!rows.map(r => r.name).includes(req.name)) {
    sheet.addRow(req)
  }
}

/**
 * E X A M P L E
 * 
 * req {
 *  id: 'imdb.com/title/tt6751668',
 *  name: 'Parasite',
 *  date: '2018',
 *  season: '',
 *  user: 'duckyb',
 *  timestamp: 108000
 * }
 */
module.exports.checkExisting = async (req) => {
  const doc = new GoogleSpreadsheet('1Qxqong-pnXrPPRUTyIKKrdt7joK5JRaP3oqFobGaKLQ')
  await doc.useServiceAccountAuth(require('./product-dealer-bot-84bd072ff700.json'));
  await doc.loadInfo();
  const sheet = doc.sheetsById['0'];

  const rows = await sheet.getRows();
  const existing = rows.find(r => r.id === req.id);
  if (existing) {
    return existing
  }
  return false;
}

module.exports.saveRequest = async (req) => {
  const doc = new GoogleSpreadsheet('1Qxqong-pnXrPPRUTyIKKrdt7joK5JRaP3oqFobGaKLQ')
  await doc.useServiceAccountAuth(require('./product-dealer-bot-84bd072ff700.json'));
  await doc.loadInfo();
  const sheet = doc.sheetsById['0'];
  sheet.addRow(req)
}

module.exports.deleteRequest = async (req) => {
  const doc = new GoogleSpreadsheet('1Qxqong-pnXrPPRUTyIKKrdt7joK5JRaP3oqFobGaKLQ')
  await doc.useServiceAccountAuth(require('./product-dealer-bot-84bd072ff700.json'));
  await doc.loadInfo();
  const sheet = doc.sheetsById['0'];
  const rows = await sheet.getRows();
  await rows.find(r => r.id == req.id).del().then((res, err) => {
    return true;
  })
}
