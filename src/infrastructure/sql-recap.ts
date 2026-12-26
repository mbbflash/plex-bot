import type { RecapMessage } from '../domain/recap-text';
import type { BotDatabase, SqlDatabase } from './bot-database';

const CONTROL_KEY = 'recap';

/** L'anteprima in attesa di una scelta, già pronta da pubblicare così com'è. */
export interface RecapDraft {
  id: string;
  messages: RecapMessage[];
  keys: string[];
  total: number;
  /** Fino a quando sono state contate le aggiunte. */
  until: number;
  /** Quanti messaggi sono già usciti: dopo un errore si riprende da qui. */
  sent: number;
  /** Resta vero se il bot si è fermato mentre pubblicava. */
  sending?: boolean;
}

/**
 * Tutto sta in poche righe: migliaia di titoli separati consumerebbero la quota di scritture.
 * La data dell'ultimo recap è anche nella tabella di controllo, che finisce nel backup.
 */
export class SqlRecap {
  constructor(
    private readonly sql: SqlDatabase,
    private readonly database: BotDatabase
  ) {
    sql.exec('CREATE TABLE IF NOT EXISTS bot_recap (name TEXT PRIMARY KEY, value TEXT)');
  }

  /** `undefined` finché non è stato fissato il punto di partenza. */
  known(): Set<string> | undefined {
    const saved = this.get<string[]>('known');
    return saved && new Set(saved);
  }

  remember(keys: Iterable<string>): void {
    this.set('known', [...new Set([...(this.known() ?? []), ...keys])]);
  }

  /** Il mese già controllato, contato dall'anno zero. */
  get checkedMonth(): number {
    return this.get<number>('checked') ?? 0;
  }

  set checkedMonth(month: number) {
    this.set('checked', month);
  }

  /** Qualcuno ha scritto `/recap` e aspetta l'anteprima. */
  get asked(): boolean {
    return this.get<boolean>('asked') ?? false;
  }

  set asked(value: boolean) {
    this.set('asked', value);
  }

  get draft(): RecapDraft | undefined {
    return this.get<RecapDraft>('draft');
  }

  set draft(draft: RecapDraft | undefined) {
    this.set('draft', draft ?? null);
  }

  private async control() {
    const rows = await this.database.table('bot_control').getRows();
    return rows.find((row) => row.get('key') === CONTROL_KEY);
  }

  /** Da quando partono le novità non ancora annunciate. */
  async since(): Promise<number | undefined> {
    return Number((await this.control())?.get('started_at')) || undefined;
  }

  async setSince(time: number): Promise<void> {
    const row = await this.control();
    if (row) {
      row.assign({ started_at: String(time) });
      await row.save();
    } else {
      await this.database
        .table('bot_control')
        .addRow({ key: CONTROL_KEY, mode: 'on', started_at: String(time) });
    }
  }

  private get<Value>(name: string): Value | undefined {
    const [row] = this.sql.exec('SELECT value FROM bot_recap WHERE name = ?', name).toArray();
    return row ? ((JSON.parse(String(row.value)) as Value | null) ?? undefined) : undefined;
  }

  private set(name: string, value: unknown): void {
    this.sql.exec(
      'INSERT OR REPLACE INTO bot_recap (name, value) VALUES (?, ?)',
      name,
      JSON.stringify(value)
    );
  }
}
