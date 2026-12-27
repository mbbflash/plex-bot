import { parseDonationUrl } from '../src/domain/donation-url';

it.each([undefined, '', '  '])('hides donations when the value is %j', (value) => {
  expect(parseDonationUrl(value)).toBeUndefined();
});

it.each(['https://example.test/dona', ' example.test/dona '])('accepts %j', (value) => {
  expect(parseDonationUrl(value)).toBe('https://example.test/dona');
});

it.each([
  'http://example.test/dona',
  'javascript://example.test',
  'dona',
  'https://a:b@example.test',
])('refuses %j without repeating it', (value) => {
  expect(() => parseDonationUrl(value)).toThrow(/^DONATION_URL must be a valid HTTPS address/);
});
