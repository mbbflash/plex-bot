import { parsePublicLink } from './public-link';

/** Link per le donazioni scelto da chi gestisce il bot. Se manca, il bot non ne parla. */
export const parseDonationUrl = (value?: string): string | undefined =>
  parsePublicLink('DONATION_URL', value);
