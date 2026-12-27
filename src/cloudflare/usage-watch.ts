import {
  alertLevels,
  isLasting,
  limitNames,
  usageAlertText,
  usedPercent,
  type Usage,
  type UsageAlert,
} from '../domain/free-limits';
import type { SqlDatabase } from '../infrastructure/bot-database';

/** Lo spazio può oscillare intorno a una soglia: si riparte solo quando è sceso davvero. */
const REARM_PERCENT = 40;
const LASTING = 'sempre';

/** Ricorda, anche dopo un riavvio, di quale livello si è già scritto per ogni limite e giorno. */
export class UsageWatch {
  constructor(private readonly sql: SqlDatabase) {
    sql.exec(
      'CREATE TABLE IF NOT EXISTS bot_usage (name TEXT PRIMARY KEY, period TEXT, level INTEGER)'
    );
  }

  /** Il messaggio da mandare adesso; `confirm` va chiamata solo dopo averlo inviato. */
  news(usage: Usage, now: number): { text: string; confirm: () => void } | undefined {
    const today = new Date(now).toISOString().slice(0, 10);
    const period = (name: UsageAlert['name']) => (isLasting(name) ? LASTING : today);
    const told = new Map(
      this.sql
        .exec('SELECT name, period, level FROM bot_usage')
        .toArray()
        .map((row) => [`${row.name} ${row.period}`, Number(row.level)])
    );
    const alerts = limitNames.flatMap((name): UsageAlert[] => {
      const value = usage[name].today;
      const percent = usedPercent(name, value);
      const known = told.get(`${name} ${period(name)}`) ?? 0;
      if (isLasting(name) && known && percent < REARM_PERCENT) {
        this.sql.exec('DELETE FROM bot_usage WHERE name = ?', name);
      }
      // Solo il livello più alto: chi salta oltre il 90% non riceve anche l'avviso del 50%.
      const level = alertLevels.find((item) => percent >= item);
      return level && level > known ? [{ name, level, value }] : [];
    });
    if (!alerts.length) {
      return undefined;
    }
    return {
      text: usageAlertText(alerts, now),
      confirm: () => {
        for (const { name, level } of alerts) {
          this.sql.exec(
            'INSERT OR REPLACE INTO bot_usage (name, period, level) VALUES (?, ?, ?)',
            name,
            period(name),
            level
          );
        }
      },
    };
  }
}
