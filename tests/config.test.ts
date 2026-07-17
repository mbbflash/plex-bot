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

  afterEach(() => {
    restoreEnvironmentVariable('TELEGRAM_DEV_BOT_TOKEN', originalToken);
    restoreEnvironmentVariable('TELEGRAM_DEV_LOG_CHANNEL_ID', originalChannelId);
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
});

describe('production config', () => {
  const originalToken = process.env.TELEGRAM_BOT_TOKEN;
  const originalBotInfo = process.env.TELEGRAM_BOT_INFO_JSON;
  const originalChannelId = process.env.TELEGRAM_LOG_CHANNEL_ID;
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
  });

  it('reads Telegram credentials from the environment', () => {
    process.env.TELEGRAM_BOT_TOKEN = 'production-token';
    process.env.TELEGRAM_BOT_INFO_JSON = JSON.stringify(botInfo);
    process.env.TELEGRAM_LOG_CHANNEL_ID = '-1009876543210';

    expect(config.production()).toEqual({
      token: 'production-token',
      botInfo,
      logChannel: '-1009876543210',
      polling: false,
    });
  });

  it('fails fast when production credentials are missing', () => {
    delete process.env.TELEGRAM_BOT_TOKEN;
    process.env.TELEGRAM_BOT_INFO_JSON = JSON.stringify(botInfo);
    process.env.TELEGRAM_LOG_CHANNEL_ID = '-1009876543210';

    expect(() => config.production()).toThrow('Missing TELEGRAM_BOT_TOKEN');
  });

  it.each(['not-json', '{}'])('rejects invalid Telegram bot info: %s', (botInfoJson) => {
    process.env.TELEGRAM_BOT_TOKEN = 'production-token';
    process.env.TELEGRAM_BOT_INFO_JSON = botInfoJson;
    process.env.TELEGRAM_LOG_CHANNEL_ID = '-1009876543210';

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
