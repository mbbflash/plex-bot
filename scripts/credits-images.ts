import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { authors, maintainer } from '../src/bot/contact';
import type { Contacts } from '../src/domain/contact-url';
import { creditedServices, tmdbCredit, type CreditedService } from '../src/domain/credits';
import type { DeployConfig } from './deploy-config';
import { escaped, png } from './svg-image';

/**
 * Cartella sul PC, ignorata da Git: i loghi sono marchi di altri e le immagini finite contengono
 * i contatti. Senza loghi restano i nomi.
 */
export const creditsFolder = 'credits';

// Il disegno è in unità da 337 di larghezza, quanto una foto in una chat sul telefono.
const WIDTH = 337;
const ROW = 27;
const MARGIN = 20;
// L'etichetta più lunga a sinistra e i due contatti a destra lasciano lo stesso margine.
const LEFT = 136;
const RIGHT = 148;
const VALUE = 15;
/** Larghezza media di una lettera di Roboto, in parti dell'altezza; il margine copre la differenza. */
const LETTER = 0.53;

/** I loghi che contengono già il nome lo sostituiscono; gli altri gli stanno accanto. */
const wordmarks: Record<string, { width: number; height: number }> = {
  Plex: { width: 41, height: 19 },
  IMDb: { width: 41, height: 20 },
  // TMDB chiede che il suo logo si noti meno di quello del bot; qui è anche il più piccolo.
  TMDB: { width: 66, height: 9 },
};
const icon = { width: 24, height: 22 };

/** `Claude Code` → `claude-code.svg`. */
export const logoFile = (name: string, folder = creditsFolder) =>
  join(folder, 'logos', `${name.toLowerCase().replaceAll(' ', '-')}.svg`);

const text = (at: { x: number; y: number; size: number }, content: string, rest: string) =>
  `<text x="${at.x}" y="${at.y}" font-size="${at.size}" ${rest}>${escaped(content)}</text>`;

const label = (y: number, content: string) =>
  text({ x: LEFT, y: y + 4.5, size: 13 }, content, 'fill="#a79f90" text-anchor="end"');

/** La misura più grande, fino a `size`, con cui il testo resta nello spazio dato. */
const fitted = (content: string, size: number, room: number) =>
  Math.min(size, room / (content.length * LETTER));

const value = (x: number, y: number, content: string) => {
  const size = fitted(content, VALUE, WIDTH - MARGIN - x);
  return text({ x, y: y + size * 0.35, size }, content, 'fill="#f2ead8" font-weight="500"');
};

/** Due contatti che insieme non ci stanno vanno su due righe: stringerli li renderebbe illeggibili. */
const peopleLines = (names: string[]): string[] => {
  const line = names.join(' e ');
  return fitted(line, VALUE, WIDTH - MARGIN - RIGHT) < VALUE
    ? names.map((name, index) => (index < names.length - 1 ? `${name} e` : name))
    : [line];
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
  {
    serverName,
    serverOwner,
    ...contacts
  }: Contacts & Partial<Pick<DeployConfig, 'serverName' | 'serverOwner'>>,
  services: CreditedService[],
  folder = creditsFolder
): string => {
  const people = authors(contacts).map(({ name }) => name);
  const owner = maintainer(contacts)?.name;
  const rows: string[] = [];
  // Su una riga sola la frase con il proprietario sarebbe troppo piccola sul telefono.
  const subtitles = serverOwner
    ? ['il bot per le richieste', `al server Plex di ${serverOwner}`]
    : ['il bot delle richieste'];
  let y = 123 + subtitles.length * 17;
  const row = (content: string) => {
    rows.push(content);
    y += ROW;
  };
  if (people.length) {
    const [first, ...others] = peopleLines(people);
    row(label(y, 'Realizzato da') + value(RIGHT, y, first));
    others.forEach((line) => row(value(RIGHT, y, line)));
    if (owner) {
      row(label(y, 'Mantenuto da') + value(RIGHT, y, owner));
    }
    y += 14;
  }
  services.forEach((service) => row(serviceRow(y, service, folder)));
  const name = `${serverName || 'Plex'} bot`.toUpperCase();
  const title = text(
    // Bebas Neue con la spaziatura occupa poco meno di metà dell'altezza per lettera.
    { x: WIDTH / 2, y: 80, size: Math.min(74, (WIDTH - MARGIN * 2) / (name.length * 0.46)) },
    name,
    'text-anchor="middle" fill="#ffd9a0" font-family="Bebas Neue" letter-spacing="4"'
  );
  const subtitle = subtitles
    .map((line, index) =>
      text(
        {
          x: WIDTH / 2,
          y: 105 + index * 17,
          size: fitted(line, 13, WIDTH - MARGIN * 2),
        },
        line,
        'text-anchor="middle" fill="#a79f90"'
      )
    )
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WIDTH} ${y + 5}" font-family="Roboto"><rect width="100%" height="100%" fill="#0b0a0f"/>${title}${subtitle}${rows.join('')}</svg>`;
};

type ImageConfig = Pick<
  DeployConfig,
  | 'serverName'
  | 'serverOwner'
  | 'contactUrl'
  | 'secondContactName'
  | 'secondContactUrl'
  | 'plexToken'
  | 'tmdbToken'
>;

/** Con TMDB acceso serve il suo logo: senza, il bot usa il testo e manda il logo a parte. */
export const creditsImages = async (
  config: ImageConfig,
  folder = creditsFolder
): Promise<{ plain: Buffer; withTmdb?: Buffer }> => {
  const names = {
    serverName: config.serverName,
    serverOwner: config.serverOwner,
    ...(config.contactUrl && { owner: config.contactUrl }),
    ...(config.secondContactUrl && {
      second: { name: config.secondContactName, url: config.secondContactUrl },
    }),
  };
  const services = creditedServices({ plex: Boolean(config.plexToken), cloudflare: true });
  const plain = await png(creditsSvg(names, services, folder));
  if (!config.tmdbToken || !existsSync(logoFile(tmdbCredit.name, folder))) {
    return { plain };
  }
  return { plain, withTmdb: await png(creditsSvg(names, [...services, tmdbCredit], folder)) };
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
