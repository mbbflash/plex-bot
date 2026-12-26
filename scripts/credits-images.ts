import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { initWasm, Resvg } from '@resvg/resvg-wasm';
import { authors, maintainer } from '../src/bot/contact';
import type { Contacts } from '../src/domain/contact-url';
import { creditedServices, tmdbCredit, type CreditedService } from '../src/domain/credits';
import type { DeployConfig } from './deploy-config';

/**
 * Cartella sul PC, ignorata da Git: i loghi sono marchi di altri e le immagini finite contengono
 * i contatti. Senza loghi restano i nomi.
 */
export const creditsFolder = 'credits';

// Il disegno è in unità da 337 di larghezza, quanto una foto in una chat sul telefono.
const WIDTH = 337;
const PIXELS = 1348;
const ROW = 27;
const LEFT = 154;
const RIGHT = 166;

/** I loghi che contengono già il nome lo sostituiscono; gli altri gli stanno accanto. */
const wordmarks: Record<string, { width: number; height: number }> = {
  Plex: { width: 41, height: 19 },
  IMDb: { width: 41, height: 20 },
  // TMDB chiede che il suo logo si noti meno di quello del bot; qui è anche il più piccolo.
  TMDB: { width: 66, height: 9 },
};
const icon = { width: 24, height: 22 };

const escaped = (text: string) =>
  text.replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);

/** `Claude Code` → `claude-code.svg`. */
export const logoFile = (name: string, folder = creditsFolder) =>
  join(folder, 'logos', `${name.toLowerCase().replaceAll(' ', '-')}.svg`);

const text = (at: { x: number; y: number; size: number }, content: string, rest: string) =>
  `<text x="${at.x}" y="${at.y}" font-size="${at.size}" ${rest}>${escaped(content)}</text>`;

const label = (y: number, content: string) =>
  text({ x: LEFT, y: y + 4.5, size: 13 }, content, 'fill="#a79f90" text-anchor="end"');

/** Due contatti lunghi si stringono invece di uscire dal bordo. */
const value = (x: number, y: number, content: string) => {
  const size = Math.min(15, (WIDTH - 8 - x) / (content.length * 0.53));
  return text({ x, y: y + 5.3, size }, content, 'fill="#f2ead8" font-weight="500"');
};

const serviceRow = (y: number, { name, role }: CreditedService, folder: string) => {
  const file = logoFile(name, folder);
  if (!existsSync(file)) {
    return label(y, role) + value(RIGHT, y, name);
  }
  const { width, height } = wordmarks[name] ?? icon;
  const logo = `<image x="${RIGHT}" y="${y - height / 2}" width="${width}" height="${height}" preserveAspectRatio="xMinYMid meet" href="data:image/svg+xml;base64,${readFileSync(file).toString('base64')}"/>`;
  return label(y, role) + logo + (name in wordmarks ? '' : value(RIGHT + width + 6, y, name));
};

/** L'immagine di `/credits`: titolo, persone e un servizio per riga. */
export const creditsSvg = (
  contacts: Contacts,
  services: CreditedService[],
  folder = creditsFolder
): string => {
  const people = authors(contacts).map(({ name }) => name);
  const owner = maintainer(contacts)?.name;
  const rows: string[] = [];
  let y = 140;
  const row = (content: string) => {
    rows.push(content);
    y += ROW;
  };
  if (people.length) {
    row(label(y, 'Realizzato da') + value(RIGHT, y, people.join(' e ')));
    if (owner) {
      row(label(y, 'Mantenuto da') + value(RIGHT, y, owner));
    }
    y += 14;
  }
  services.forEach((service) => row(serviceRow(y, service, folder)));
  const title = text(
    { x: WIDTH / 2 + 2, y: 80, size: 74 },
    'MATFLIX',
    'text-anchor="middle" fill="#ffd9a0" font-family="Bebas Neue" letter-spacing="4"'
  );
  const subtitle = text(
    { x: WIDTH / 2, y: 105, size: 13 },
    'il bot delle richieste',
    'text-anchor="middle" fill="#a79f90"'
  );
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WIDTH} ${y + 5}" font-family="Roboto"><rect width="100%" height="100%" fill="#0b0a0f"/>${title}${subtitle}${rows.join('')}</svg>`;
};

const fontFiles = [
  '@expo-google-fonts/roboto/400Regular/Roboto_400Regular.ttf',
  '@expo-google-fonts/roboto/500Medium/Roboto_500Medium.ttf',
  '@expo-google-fonts/bebas-neue/400Regular/BebasNeue_400Regular.ttf',
];

let ready: Promise<void> | undefined;
const png = async (svg: string): Promise<Buffer> => {
  ready ??= initWasm(readFileSync(require.resolve('@resvg/resvg-wasm/index_bg.wasm')));
  await ready;
  // I font del progetto e non quelli del PC: l'immagine esce uguale ovunque.
  const fontBuffers = fontFiles.map((file) => readFileSync(require.resolve(file)));
  const image = new Resvg(svg, {
    fitTo: { mode: 'width', value: PIXELS },
    font: { fontBuffers, defaultFontFamily: 'Roboto' },
  });
  return Buffer.from(image.render().asPng());
};

type ImageConfig = Pick<
  DeployConfig,
  'contactUrl' | 'secondContactName' | 'secondContactUrl' | 'plexToken' | 'tmdbToken'
>;

/** Con TMDB acceso serve il suo logo: senza, il bot usa il testo e manda il logo a parte. */
export const creditsImages = async (
  config: ImageConfig,
  folder = creditsFolder
): Promise<{ plain: Buffer; withTmdb?: Buffer }> => {
  const contacts: Contacts = {
    ...(config.contactUrl && { owner: config.contactUrl }),
    ...(config.secondContactUrl && {
      second: { name: config.secondContactName, url: config.secondContactUrl },
    }),
  };
  const services = creditedServices({ plex: Boolean(config.plexToken), cloudflare: true });
  const plain = await png(creditsSvg(contacts, services, folder));
  if (!config.tmdbToken || !existsSync(logoFile(tmdbCredit.name, folder))) {
    return { plain };
  }
  return { plain, withTmdb: await png(creditsSvg(contacts, [...services, tmdbCredit], folder)) };
};

/**
 * Prepara i file da pubblicare insieme al Worker e i loro indirizzi. Il nome dipende dal
 * contenuto: non si indovina, e Telegram non riusa un'immagine vecchia.
 */
export const writeCreditsAssets = async (
  config: ImageConfig,
  url: string,
  directory: string,
  folder = creditsFolder
): Promise<Record<string, string>> => {
  const { plain, withTmdb } = await creditsImages(config, folder);
  mkdirSync(directory, { recursive: true });
  const save = (image: Buffer): string => {
    const name = `${createHash('sha256').update(image).digest('hex').slice(0, 32)}.png`;
    writeFileSync(join(directory, name), image);
    return `${url}/${name}`;
  };
  return {
    CREDITS_IMAGE_URL: save(plain),
    ...(withTmdb && { CREDITS_IMAGE_TMDB_URL: save(withTmdb) }),
  };
};
