import { parsePublicLink } from './public-link';

// Il contatto compare anche negli avvisi dei pulsanti, che Telegram limita a 200 caratteri.
const LONGEST = 80;

/** Pagina per scrivere a chi gestisce il bot. Se manca, i testi non propongono un link. */
const contactUrl = (name: string, value?: string): string | undefined => {
  const url = parsePublicLink(name, value);
  if (url && url.length > LONGEST) {
    throw new Error(`${name} must have at most ${LONGEST} characters.`);
  }
  return url;
};

export interface Contacts {
  /** Chi gestisce il server Plex. */
  owner?: string;
  /** Chi ha realizzato il bot insieme a chi lo gestisce; compare solo nei crediti. */
  second?: { name: string; url: string };
}

type Values = Record<string, string | undefined>;

export const parseContacts = (values: Values): Contacts => {
  const url = contactUrl('SECOND_CONTACT_URL', values.SECOND_CONTACT_URL);
  const name = values.SECOND_CONTACT_NAME?.trim() ?? '';
  if (Boolean(url) !== Boolean(name)) {
    throw new Error('Set both SECOND_CONTACT_NAME and SECOND_CONTACT_URL, or neither.');
  }
  if (name && !/^\p{L}[\p{L} '’]{0,29}$/u.test(name)) {
    throw new Error('SECOND_CONTACT_NAME must be a short name made of letters.');
  }
  return {
    owner: contactUrl('CONTACT_URL', values.CONTACT_URL),
    ...(url && { second: { name, url } }),
  };
};
