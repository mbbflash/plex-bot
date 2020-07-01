/**
 * Read the docs:
 * https://theoephraim.github.io/node-google-spreadsheet/#/
 */
const { GoogleSpreadsheet } = require('google-spreadsheet');
const moment = require('moment');
moment.locale('it_IT');

module.exports.Sheet = class Sheet {
  constructor() {
    this.doc = new GoogleSpreadsheet('1Qxqong-pnXrPPRUTyIKKrdt7joK5JRaP3oqFobGaKLQ');
    this.doc.useServiceAccountAuth(require('../product-dealer-bot-84bd072ff700.json'));
    this.doc.loadInfo().then(() => {
      return this.sheet = this.doc.sheetsById['0'];
    })
  }

  /**
   * Check if the requested item was
   * already inserted
   */
  async getRow(req) {
    const rows = await this.sheet.getRows();
    const row = rows.find(r => r.id === req.id);
    if (row) {
      return row
    }
    return false;
  }

  /**
   * Insert the requested item in a new row
   */
  async saveRequest(req) {
    this.sheet.addRow(req)
  }

  /**
   * Delete the item from the database
   */
  async deleteRequest(req) {
    const rows = await this.sheet.getRows();
    await rows.find(r => r.id === req.id).del().then((res, err) => {
      if (res) return true;
      if (err) return false;
    })
  }

  /**
   * Update a row
   */
  async updateRequest({ id }, update) {
    const rows = await this.sheet.getRows();
    let i = rows.findIndex(r => r.id == id);
    if (i >= 0) {
      Object.keys(update).forEach(d => {
        rows[i][d] = update[d];
      })
      rows[i].save();
    }
  }

  /**
   * Add a user to the requesting users list
   */
  async addUser({ id }, uid) {
    const rows = await this.sheet.getRows();
    let i = rows.findIndex(r => r.id === id);
    if (i) {
      rows[i].users += `&${uid}`;
      rows[i].save();
    }
  }
}
