/**
 * Read the docs:
 * https://theoephraim.github.io/node-google-spreadsheet/#/
 */
const { GoogleSpreadsheet } = require('google-spreadsheet');
const { isClosed } = require('./helpers');

module.exports.Sheet = class Sheet {
  constructor() {
    this.sheet = {};
    this.doc = new GoogleSpreadsheet('1Qxqong-pnXrPPRUTyIKKrdt7joK5JRaP3oqFobGaKLQ');
    this.doc.useServiceAccountAuth(require('../product-dealer-bot-84bd072ff700.json'));
    this.doc.loadInfo().then(() => {
      this.sheet = this.doc.sheetsById['0'];
    });
  }

  loadSheet() {
    return this.doc.loadInfo().then(() => this.doc.sheetsById['0']);
  }

  /**
   * Check if the requested item was
   * already inserted
   */
  async getRow(req) {
    // find the open row for the id and return it.
    // Closed rows (completata/declinata) are historical and ignored,
    // so a request for an already-closed title creates a new row.
    return this.loadSheet().then(async (sheet) => {
      const rows = await sheet.getRows();
      const row = rows.find((r) => r.id === req.id && !isClosed(r));
      if (row) return row;
      return Promise.resolve(false);
    });
  }

  /**
   * Return every row where the given Telegram id appears
   * in the `users` column (values joined with `&`).
   */
  async getRowsByUser(uid) {
    return this.loadSheet().then(async (sheet) => {
      const rows = await sheet.getRows();
      return rows.filter((r) => r.users.split('&').includes(String(uid)));
    });
  }

  /**
   * Insert the requested item in a new row
   */
  async saveRequest(req) {
    this.loadSheet().then(async (sheet) => {
      sheet.addRow(req);
    });
  }

  /**
   * Delete the item from the database
   */
  async deleteRequest(req) {
    this.loadSheet().then(async (sheet) => {
      const rows = await sheet.getRows();
      await rows
        .find((r) => r.id === req.id)
        .del()
        .then((res, err) => {
          if (res) return true;
          if (err) return false;
        });
    });
  }

  /**
   * Update a row
   */
  async updateRequest({ id }, update) {
    this.loadSheet().then(async (sheet) => {
      const rows = await sheet.getRows();
      const i = rows.findIndex((r) => r.id === id && !isClosed(r));
      if (i >= 0) {
        Object.keys(update).forEach((d) => {
          rows[i][d] = update[d];
        });
        rows[i].save();
      }
    });
  }

  /**
   * Add a user to the requesting users list
   */
  async addUser({ id }, uid) {
    this.loadSheet().then(async (sheet) => {
      const rows = await sheet.getRows();
      const i = rows.findIndex((r) => r.id === id);
      if (i) {
        rows[i].users += `&${uid}`;
        rows[i].save();
      }
    });
  }
};
