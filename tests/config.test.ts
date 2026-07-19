import config from '../src/config/environment';

const restoreEnvironmentVariable = (name: string, value: string | undefined): void => {
  if (value === undefined) {
    delete process.env[name];
  } else {
    process.env[name] = value;
  }
};

describe('development config', () => {
  const originalToken = process.env.TELEGRAM_DEV_BOT_TOKEN;
  const originalChannelId = process.env.TELEGRAM_DEV_LOG_CHANNEL_ID;
  const originalTmdbToken = process.env.TMDB_DEV_API_TOKEN;
  const plexNames = [
    'PLEX_DEV_BASE_URL',
    'PLEX_DEV_TOKEN',
    'PLEX_DEV_SERVER_MACHINE_ID',
    'PLEX_DEV_MOVIE_LIBRARY_IDS',
    'PLEX_DEV_SHOW_LIBRARY_IDS',
  ];
  const originalPlex = Object.fromEntries(plexNames.map((name) => [name, process.env[name]]));

  afterEach(() => {
    restoreEnvironmentVariable('TELEGRAM_DEV_BOT_TOKEN', originalToken);
    restoreEnvironmentVariable('TELEGRAM_DEV_LOG_CHANNEL_ID', originalChannelId);
    restoreEnvironmentVariable('TMDB_DEV_API_TOKEN', originalTmdbToken);
    for (const name of plexNames) {
      restoreEnvironmentVariable(name, originalPlex[name]);
    }
  });

  it('reads Telegram credentials from the environment', () => {
    process.env.TELEGRAM_DEV_BOT_TOKEN = 'developer-token';
    process.env.TELEGRAM_DEV_LOG_CHANNEL_ID = '-1001234567890';
    delete process.env.TMDB_DEV_API_TOKEN;

    expect(config.development()).toEqual({
      token: 'developer-token',
      logChannel: '-1001234567890',
      polling: true,
    });
  });

  it('uses an optional development TMDB token without exposing it', () => {
    process.env.TELEGRAM_DEV_BOT_TOKEN = 'developer-token';
    process.env.TELEGRAM_DEV_LOG_CHANNEL_ID = '-1001234567890';
    process.env.TMDB_DEV_API_TOKEN = 'development-tmdb-secret';

    expect(config.development().tmdb).toEqual({ apiToken: 'development-tmdb-secret' });
  });

  it('fails fast when the token is missing', () => {
    delete process.env.TELEGRAM_DEV_BOT_TOKEN;
    process.env.TELEGRAM_DEV_LOG_CHANNEL_ID = '-1001234567890';

    expect(() => config.development()).toThrow('Missing TELEGRAM_DEV_BOT_TOKEN');
  });

  it('fails fast when the channel ID is missing', () => {
    process.env.TELEGRAM_DEV_BOT_TOKEN = 'developer-token';
    delete process.env.TELEGRAM_DEV_LOG_CHANNEL_ID;

    expect(() => config.development()).toThrow('Missing TELEGRAM_DEV_LOG_CHANNEL_ID');
  });

  it('disables Plex when every development value is absent', () => {
    process.env.TELEGRAM_DEV_BOT_TOKEN = 'developer-token';
    process.env.TELEGRAM_DEV_LOG_CHANNEL_ID = '-1001234567890';
    for (const name of plexNames) {
      delete process.env[name];
    }

    expect(config.development().plex).toBeUndefined();
  });

  it('rejects partial Plex development configuration without exposing the token', () => {
    process.env.TELEGRAM_DEV_BOT_TOKEN = 'developer-token';
    process.env.TELEGRAM_DEV_LOG_CHANNEL_ID = '-1001234567890';
    process.env.PLEX_DEV_TOKEN = 'super-secret';

    expect(() => config.development()).toThrow('Missing PLEX_DEV_BASE_URL');
    try {
      config.development();
    } catch (error) {
      expect(String(error)).not.toContain('super-secret');
    }
  });

  it.each([
    ['ftp://plex.test', '1', '2'],
    ['https://plex.test', '', '2'],
    ['https://plex.test', 'movie', '2'],
  ])('rejects invalid Plex URL or section IDs', (url, movieIds, showIds) => {
    process.env.TELEGRAM_DEV_BOT_TOKEN = 'developer-token';
    process.env.TELEGRAM_DEV_LOG_CHANNEL_ID = '-1001234567890';
    process.env.PLEX_DEV_BASE_URL = url;
    process.env.PLEX_DEV_TOKEN = 'secret';
    process.env.PLEX_DEV_SERVER_MACHINE_ID = 'machine';
    process.env.PLEX_DEV_MOVIE_LIBRARY_IDS = movieIds;
    process.env.PLEX_DEV_SHOW_LIBRARY_IDS = showIds;

    expect(() => config.development()).toThrow();
  });
});

const productionPlexValues = {
  PLEX_BASE_URL: 'https://plex.example.invalid:32400',
  PLEX_TOKEN: 'production-plex-token',
  PLEX_SERVER_MACHINE_ID: 'machine-id',
  PLEX_MOVIE_LIBRARY_IDS: '1,2',
  PLEX_SHOW_LIBRARY_IDS: '3,4',
};

const productionBotInfo = {
  id: 1,
  is_bot: true,
  first_name: 'Plex Bot',
  username: 'plex_bot',
  can_join_groups: true,
  can_read_all_group_messages: false,
  supports_inline_queries: false,
  can_connect_to_business: false,
  has_main_web_app: false,
  has_topics_enabled: false,
  allows_users_to_create_topics: false,
  can_manage_bots: false,
  supports_join_request_queries: false,
};

const originalProduction = {
  TELEGRAM_BOT_TOKEN: process.env.TELEGRAM_BOT_TOKEN,
  TELEGRAM_BOT_INFO_JSON: process.env.TELEGRAM_BOT_INFO_JSON,
  TELEGRAM_LOG_CHANNEL_ID: process.env.TELEGRAM_LOG_CHANNEL_ID,
  TMDB_API_TOKEN: process.env.TMDB_API_TOKEN,
  ...Object.fromEntries(Object.keys(productionPlexValues).map((name) => [name, process.env[name]])),
};

const restoreProduction = (): void => {
  for (const [name, value] of Object.entries(originalProduction)) {
    restoreEnvironmentVariable(name, value);
  }
};

const setValidProduction = (): void => {
  process.env.TELEGRAM_BOT_TOKEN = 'production-token';
  process.env.TELEGRAM_BOT_INFO_JSON = JSON.stringify(productionBotInfo);
  process.env.TELEGRAM_LOG_CHANNEL_ID = '-1009876543210';
  process.env.TMDB_API_TOKEN = 'production-tmdb-token';
  Object.assign(process.env, productionPlexValues);
};

describe('production config values', () => {
  afterEach(() => {
    restoreProduction();
  });

  it('reads Telegram credentials from the environment', () => {
    setValidProduction();

    expect(config.production()).toEqual({
      token: 'production-token',
      botInfo: productionBotInfo,
      logChannel: '-1009876543210',
      polling: false,
      plex: {
        baseUrl: 'https://plex.example.invalid:32400',
        token: 'production-plex-token',
        machineId: 'machine-id',
        movieLibraryIds: ['1', '2'],
        showLibraryIds: ['3', '4'],
      },
      tmdb: { apiToken: 'production-tmdb-token' },
    });
  });
});

describe('production config validation', () => {
  afterEach(restoreProduction);

  it('fails fast when production credentials are missing', () => {
    setValidProduction();
    delete process.env.TELEGRAM_BOT_TOKEN;

    expect(() => config.production()).toThrow('Missing TELEGRAM_BOT_TOKEN');
  });

  it('requires complete Plex production configuration', () => {
    setValidProduction();
    for (const name of Object.keys(productionPlexValues)) {
      delete process.env[name];
    }

    expect(() => config.production()).toThrow('Missing PLEX_BASE_URL');
  });

  it.each(['not-json', '{}'])('rejects invalid Telegram bot info: %s', (botInfoJson) => {
    setValidProduction();
    process.env.TELEGRAM_BOT_INFO_JSON = botInfoJson;

    expect(() => config.production()).toThrow('TELEGRAM_BOT_INFO_JSON must be valid');
  });

  it('requires the production TMDB token without exposing other credentials', () => {
    setValidProduction();
    delete process.env.TMDB_API_TOKEN;

    expect(() => config.production()).toThrow('Missing TMDB_API_TOKEN');
  });
});

describe('Google service-account config', () => {
  const originalCredentials = process.env.GOOGLE_SERVICE_ACCOUNT_JSON;

  afterEach(() => {
    restoreEnvironmentVariable('GOOGLE_SERVICE_ACCOUNT_JSON', originalCredentials);
  });

  it('parses credentials from JSON', () => {
    process.env.GOOGLE_SERVICE_ACCOUNT_JSON = JSON.stringify({
      client_email: 'bot@example.iam.gserviceaccount.com',
      private_key: 'fake-key',
    });

    expect(config.googleServiceAccount()).toEqual({
      client_email: 'bot@example.iam.gserviceaccount.com',
      private_key: 'fake-key',
    });
  });

  it.each(['not-json', '{}'])('rejects invalid credentials: %s', (credentials) => {
    process.env.GOOGLE_SERVICE_ACCOUNT_JSON = credentials;

    expect(() => config.googleServiceAccount()).toThrow(
      'GOOGLE_SERVICE_ACCOUNT_JSON must be valid JSON'
    );
  });
});
