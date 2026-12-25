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
