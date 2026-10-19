export const spreadsheetId = (
  env: Record<string, string | undefined> = process.env,
  development = process.argv[2] === 'dev'
): string => {
  const name = development ? 'GOOGLE_DEV_SPREADSHEET_ID' : 'GOOGLE_SPREADSHEET_ID';
  const value = env[name]?.trim();
  if (!value || !/^[A-Za-z0-9_-]+$/.test(value)) {
    throw new Error(`Missing or invalid ${name}`);
  }
  return value;
};
