export const spreadsheetId = (env: Record<string, string | undefined> = process.env): string => {
  const value = env.GOOGLE_SPREADSHEET_ID?.trim();
  if (!value || !/^[A-Za-z0-9_-]+$/.test(value)) {
    throw new Error('Missing or invalid GOOGLE_SPREADSHEET_ID');
  }
  return value;
};
