/**
 * Link per le donazioni scelto da chi gestisce il bot. Se manca, il bot non parla di donazioni.
 * Accetta anche un indirizzo senza `https://`, come lo si copia di solito da PayPal.
 */
export const parseDonationUrl = (value?: string): string | undefined => {
  const link = value?.trim();
  if (!link) {
    return undefined;
  }
  const candidate = /^[a-z][a-z\d+.-]*:\/\//i.test(link) ? link : `https://${link}`;
  const url = URL.canParse(candidate) ? new URL(candidate) : undefined;
  if (url?.protocol !== 'https:' || !url.hostname.includes('.') || url.username || url.password) {
    throw new Error('DONATION_URL must be a valid HTTPS address, or empty to hide donations.');
  }
  return url.toString();
};
