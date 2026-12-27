/** Valida un link facoltativo scelto da chi gestisce il bot, con o senza `https://`. */
export const parsePublicLink = (name: string, value?: string): string | undefined => {
  const link = value?.trim();
  if (!link) {
    return undefined;
  }
  const candidate = /^[a-z][a-z\d+.-]*:\/\//i.test(link) ? link : `https://${link}`;
  const url = URL.canParse(candidate) ? new URL(candidate) : undefined;
  if (url?.protocol !== 'https:' || !url.hostname.includes('.') || url.username || url.password) {
    throw new Error(`${name} must be a valid HTTPS address, or empty.`);
  }
  return url.toString();
};
