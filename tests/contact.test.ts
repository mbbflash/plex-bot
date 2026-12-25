import { contactButtons, setContacts } from '../src/bot/contact';
import * as template from '../src/bot/templates';
import { parseContacts } from '../src/domain/contact-url';

const access = () => [template.accessDenied(), template.accessRevoked()];
const outcomes = () => [
  template.stall('imdb.com/title/tt0133093'),
  template.deny('imdb.com/title/tt0133093'),
];
const second = { SECOND_CONTACT_NAME: 'Prova', SECOND_CONTACT_URL: 'example.test/due' };

afterEach(() => setContacts());

it('names the administrator without a link when there is no contact', () => {
  expect(contactButtons()).toEqual([]);
  for (const text of [...access(), ...outcomes(), template.donate()]) {
    expect(text).toContain('Matteo');
    expect(text).not.toMatch(/undefined|\[Matteo\]| su $/);
  }
});

it('links the configured people', () => {
  setContacts(parseContacts({ CONTACT_URL: 'example.test/uno', ...second }));
  expect(contactButtons()).toEqual([
    { text: 'Scrivi a Matteo', url: 'https://example.test/uno' },
    { text: 'Scrivi a Prova', url: 'https://example.test/due' },
  ]);
  expect(access().every((text) => text.endsWith(' su example.test/uno'))).toBe(true);
  for (const text of outcomes()) {
    expect(text).toContain(
      '[Matteo](https://example.test/uno) o [Prova](https://example.test/due)'
    );
  }
  expect(template.donate()).toContain('[Matteo](https://example.test/uno)');
});

it('accepts only one of the two people and keeps button notices short enough', () => {
  setContacts(parseContacts(second));
  expect(contactButtons()).toHaveLength(1);
  setContacts(parseContacts({ CONTACT_URL: `https://example.test/${'a'.repeat(59)}` }));
  expect(Math.max(...access().map((text) => text.length))).toBeLessThanOrEqual(200);
});

it.each([
  [{ CONTACT_URL: 'http://example.test' }, 'CONTACT_URL must be a valid'],
  [{ CONTACT_URL: `example.test/${'a'.repeat(80)}` }, 'at most 80'],
  [{ SECOND_CONTACT_NAME: 'Prova' }, 'Set both'],
  [{ SECOND_CONTACT_URL: 'example.test/due' }, 'Set both'],
  [{ ...second, SECOND_CONTACT_NAME: '[a](b)' }, 'made of letters'],
])('refuses %j', (values, message) => {
  expect(() => parseContacts(values)).toThrow(message);
});
