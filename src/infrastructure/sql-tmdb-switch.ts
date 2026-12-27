import type { TmdbSwitch } from '../domain/tmdb-switch';
import { serializeMutation } from '../domain/serial-queue';
import type { BotDatabase } from './bot-database';

const KEY = 'tmdb';

/** Una riga accanto a quella del recupero; finché nessuno sceglie non c'è e TMDB resta attivo. */
export class SqlTmdbSwitch implements TmdbSwitch {
  constructor(private readonly database: BotDatabase) {}

  private async row() {
    const rows = await this.database.table('bot_control').getRows();
    return rows.find((item) => item.get('key') === KEY);
  }

  async enabled(): Promise<boolean> {
    return (await this.row())?.get('mode') !== 'off';
  }

  async set(enabled: boolean): Promise<void> {
    const mode = enabled ? 'on' : 'off';
    await serializeMutation(async () => {
      const row = await this.row();
      if (!row) {
        await this.database.table('bot_control').addRow({ key: KEY, mode });
      } else if (row.get('mode') !== mode) {
        row.assign({ mode });
        await row.save();
      }
    });
  }
}
