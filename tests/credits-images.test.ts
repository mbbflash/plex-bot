import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { creditsSvg, logoFile, writeCreditsAssets } from '../scripts/credits-images';
import { creditedServices } from '../src/domain/credits';

const config = {
  serverName: 'Cinema',
  serverOwner: 'Anna',
  contactUrl: 'https://t.me/primo_esempio',
  secondContactName: 'Anna',
  secondContactUrl: 'https://t.me/secondo_esempio',
  plexToken: 'token',
  tmdbToken: 'token',
};
const services = creditedServices({ plex: true, cloudflare: true });
let folder = '';

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'credits-test-'));
  mkdirSync(join(folder, 'logos'));
});
afterEach(() => rmSync(folder, { recursive: true }));

const addLogo = (name: string) =>
  writeFileSync(
    logoFile(name, folder),
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 4 2"><path d="M0 0h4v2H0z"/></svg>'
  );

it('writes the names when there are no logos', () => {
  const svg = creditsSvg({}, services, folder);
  expect(svg).not.toContain('<image');
  expect(svg).not.toContain('Realizzato da');
  services.forEach(({ name }) => expect(svg).toContain(`>${name}</text>`));
});

it('puts a logo beside the name, or in its place when it contains the name', () => {
  addLogo('Plex');
  addLogo('Claude Code');
  const svg = creditsSvg({}, services, folder);
  expect(svg.match(/<image/g)).toHaveLength(2);
  expect(svg).not.toContain('>Plex</text>');
  expect(svg).toContain('>Claude Code</text>');
});

const title = (serverName?: string) =>
  creditsSvg({ serverName }, [], folder).match(/font-size="([\d.]+)"[^>]*Bebas[^>]*>([^<]*)/)!;
it('writes the name of the server, or Plex, and shrinks a long one', () => {
  expect(title('Tv').slice(1)).toEqual(['74', 'TV BOT']);
  expect(title()[2]).toBe('PLEX BOT');
  expect(Number(title('Il cinema di casa nostra')[1])).toBeLessThan(30);
});

it('says whose server it is, when the configuration has the name', () => {
  expect(creditsSvg({}, [], folder)).toContain('>il bot delle richieste</text>');
  const svg = creditsSvg({ serverOwner: 'Anna<b>' }, [], folder);
  expect(svg).toContain('>il bot per le richieste</text>');
  expect(svg).toContain('>al server Plex di Anna&#60;b&#62;</text>');
});

it('escapes the names taken from the configuration', () => {
  const svg = creditsSvg({ second: { name: `D'A<b>`, url: 'https://example.test' } }, [], folder);
  expect(svg).toContain('D&#39;A&#60;b&#62;');
});

const people = (first: string, second: string) => {
  const contacts = {
    second: { name: first, url: 'https://example.test' },
    owner: `https://t.me/${second}`,
  };
  const svg = creditsSvg(contacts, [], folder);
  return [...svg.matchAll(/font-size="([\d.]+)"[^>]*font-weight="500">([^<]*)/g)].map(
    ([, size, name]) => ({ size: Number(size), name })
  );
};
it('keeps two short contacts on one line and gives a line each to longer ones', () => {
  expect(people('Anna', 'esempio')).toEqual([
    { size: 15, name: 'Anna e @esempio' },
    { size: 15, name: '@esempio' },
  ]);
  expect(people('Anna Maria', 'secondo_esempio').map(({ name }) => name)).toEqual([
    'Anna Maria e',
    '@secondo_esempio',
    '@secondo_esempio',
  ]);
});

it('shrinks a contact that is too long even alone', () => {
  const [, longest] = people('Anna', 'a'.repeat(32));
  expect(longest.size).toBeLessThan(15);
  expect(longest.size).toBeGreaterThan(9);
});

const publish = async (values = config) => {
  const assets = join(folder, 'assets');
  const secrets = await writeCreditsAssets(values, 'https://bot.test', assets, folder);
  return { secrets, files: readdirSync(assets) };
};

it('publishes the image with TMDB only together with its logo', async () => {
  const names = await publish();
  expect(Object.keys(names.secrets)).toEqual(['CREDITS_IMAGE_URL']);
  addLogo('TMDB');
  const { secrets, files } = await publish();
  expect(Object.keys(secrets)).toEqual(['CREDITS_IMAGE_URL', 'CREDITS_IMAGE_TMDB_URL']);
  expect(secrets.CREDITS_IMAGE_URL).toBe(names.secrets.CREDITS_IMAGE_URL);
  expect(secrets.CREDITS_IMAGE_TMDB_URL).toMatch(/^https:\/\/bot\.test\/[a-f\d]{32}\.png$/);
  expect(files).toHaveLength(2);
  const off = await publish({ ...config, tmdbToken: '' });
  expect(Object.keys(off.secrets)).toEqual(['CREDITS_IMAGE_URL']);
});
