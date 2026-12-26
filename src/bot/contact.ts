import type { Contacts } from '../domain/contact-url';

// Un solo valore per tutto il processo, impostato all'avvio: i testi restano semplici funzioni.
let contacts: Contacts = {};

export const setContacts = (value: Contacts = {}): void => {
  contacts = value;
};

/** Pulsanti per scrivere alle persone configurate; nessuno se non ci sono contatti. */
export const contactButtons = (): { text: string; url: string }[] => [
  ...(contacts.owner ? [{ text: 'Scrivi a Matteo', url: contacts.owner }] : []),
  ...(contacts.second
    ? [{ text: `Scrivi a ${contacts.second.name}`, url: contacts.second.url }]
    : []),
];

/** Aggiunta a "scrivi a Matteo" nei testi senza Markdown. */
export const contactPlace = (): string =>
  contacts.owner ? ` su ${contacts.owner.replace(/^https:\/\//, '')}` : '';

const markdownLink = (name: string, url: string): string =>
  `[${name}](${url.replace(/[\\)]/g, '\\$&')})`;

/** Nome in MarkdownV2, con il link quando c'è un contatto. */
export const ownerName = (): string =>
  contacts.owner ? markdownLink('Matteo', contacts.owner) : 'Matteo';

/** Le persone a cui chiedere informazioni, in MarkdownV2. */
export const contactNames = (): string =>
  contacts.second
    ? `${ownerName()} o ${markdownLink(contacts.second.name, contacts.second.url)}`
    : ownerName();

/** `@nome` per un profilo Telegram; per ogni altra pagina resta il nome della persona. */
const handle = (name: string, url: string): string => {
  const username = url.match(/^https:\/\/t\.me\/(\w+)\/?$/)?.[1];
  return username ? `@${username}` : name;
};

/** Chi ha realizzato il bot; compare solo chi ha un contatto nella configurazione. */
export const authors = (from = contacts): { name: string; url: string }[] => {
  const { owner, second } = from;
  return [
    ...(second ? [{ name: handle(second.name, second.url), url: second.url }] : []),
    ...(owner ? [{ name: handle('Matteo', owner), url: owner }] : []),
  ];
};

/** Chi tiene in vita il bot; da nominare solo se a realizzarlo sono stati in due. */
export const maintainer = (from = contacts): { name: string; url: string } | undefined =>
  from.owner && from.second ? authors(from).at(-1) : undefined;
