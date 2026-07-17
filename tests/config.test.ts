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
    for (const name of plexNames) {
      restoreEnvironmentVariable(name, originalPlex[name]);
    }
  });

  it('reads Telegram credentials from the environment', () => {
    process.env.TELEGRAM_DEV_BOT_TOKEN = 'developer-token';
    process.env.TELEGRAM_DEV_LOG_CHANNEL_ID = '-1001234567890';

    expect(config.development()).toEqual({
      token: 'developer-token',
      logChannel: '-1001234567890',
      polling: true,
    });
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

describe('production config', () => {
  const originalToken = process.env.TELEGRAM_BOT_TOKEN;
  const originalBotInfo = process.env.TELEGRAM_BOT_INFO_JSON;
  const originalChannelId = process.env.TELEGRAM_LOG_CHANNEL_ID;
  const plexValues = {
    PLEX_BASE_URL: 'https://plex.example.invalid:32400',
    PLEX_TOKEN: 'production-plex-token',
    PLEX_SERVER_MACHINE_ID: 'machine-id',
    PLEX_MOVIE_LIBRARY_IDS: '1,2',
    PLEX_SHOW_LIBRARY_IDS: '3,4',
  };
  const originalPlex = Object.fromEntries(
    Object.keys(plexValues).map((name) => [name, process.env[name]])
  );
  const botInfo = {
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

  afterEach(() => {
    restoreEnvironmentVariable('TELEGRAM_BOT_TOKEN', originalToken);
    restoreEnvironmentVariable('TELEGRAM_BOT_INFO_JSON', originalBotInfo);
    restoreEnvironmentVariable('TELEGRAM_LOG_CHANNEL_ID', originalChannelId);
    for (const [name, value] of Object.entries(originalPlex)) {
      restoreEnvironmentVariable(name, value);
    }
  });

  it('reads Telegram credentials from the environment', () => {
    process.env.TELEGRAM_BOT_TOKEN = 'production-token';
    process.env.TELEGRAM_BOT_INFO_JSON = JSON.stringify(botInfo);
    process.env.TELEGRAM_LOG_CHANNEL_ID = '-1009876543210';
    Object.assign(process.env, plexValues);

    expect(config.production()).toEqual({
      token: 'production-token',
      botInfo,
      logChannel: '-1009876543210',
      polling: false,
      plex: {
        baseUrl: 'https://plex.example.invalid:32400',
        token: 'production-plex-token',
        machineId: 'machine-id',
        movieLibraryIds: ['1', '2'],
        showLibraryIds: ['3', '4'],
      },
    });
  });

  it('fails fast when production credentials are missing', () => {
    delete process.env.TELEGRAM_BOT_TOKEN;
    process.env.TELEGRAM_BOT_INFO_JSON = JSON.stringify(botInfo);
    process.env.TELEGRAM_LOG_CHANNEL_ID = '-1009876543210';
    Object.assign(process.env, plexValues);

    expect(() => config.production()).toThrow('Missing TELEGRAM_BOT_TOKEN');
  });

  it('requires complete Plex production configuration', () => {
    process.env.TELEGRAM_BOT_TOKEN = 'production-token';
    process.env.TELEGRAM_BOT_INFO_JSON = JSON.stringify(botInfo);
    process.env.TELEGRAM_LOG_CHANNEL_ID = '-1009876543210';
    for (const name of Object.keys(plexValues)) {
      delete process.env[name];
    }

    expect(() => config.production()).toThrow('Missing PLEX_BASE_URL');
  });

  it.each(['not-json', '{}'])('rejects invalid Telegram bot info: %s', (botInfoJson) => {
    process.env.TELEGRAM_BOT_TOKEN = 'production-token';
    process.env.TELEGRAM_BOT_INFO_JSON = botInfoJson;
    process.env.TELEGRAM_LOG_CHANNEL_ID = '-1009876543210';
    Object.assign(process.env, plexValues);

    expect(() => config.production()).toThrow('TELEGRAM_BOT_INFO_JSON must be valid');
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
