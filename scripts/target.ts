/** Un bot da pubblicare. Staging e produzione non hanno in comune né valori né Worker. */
export interface Target {
  name: 'staging' | 'production';
  /** Nome del Worker, lo stesso scritto nella sua configurazione. */
  worker: string;
  config: string;
  /** Valori segreti sul PC, ignorati da Git. */
  envFile: string;
  /** Il nome dei comandi, da mostrare nei messaggi. */
  commands: { deploy: string; database: string };
}

export const staging: Target = {
  name: 'staging',
  worker: 'plex-bot-staging',
  config: 'infra/wrangler.jsonc',
  envFile: '.env.staging',
  commands: { deploy: 'npm run deploy:cloudflare', database: 'npm run database:cloudflare' },
};

export const production: Target = {
  name: 'production',
  worker: 'plex-bot-production',
  config: 'infra/wrangler.production.jsonc',
  envFile: '.env.production',
  commands: { deploy: 'npm run deploy:production', database: 'npm run database:production' },
};

/** La produzione va sempre nominata: senza indicazioni si lavora sullo staging. */
export const chosenTarget = (args = process.argv.slice(2)): Target =>
  args.includes('--production') ? production : staging;
