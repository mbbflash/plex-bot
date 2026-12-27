import { mkdirSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { monthNames } from '../src/domain/rome-date';
import type { DeployConfig } from './deploy-config';
import { escaped, png } from './svg-image';

type CoverConfig = Pick<DeployConfig, 'recapChannel' | 'serverName' | 'serverOwner'>;

const WIDTH = 369;
const HEIGHT = 196;

/** Bebas Neue è stretto: poco più di un terzo dell'altezza per lettera. */
const fitted = (text: string, size: number) => Math.min(size, (WIDTH - 40) / (text.length * 0.36));

/** La copertina del recap; `month` da 0 a 11, oppure assente quando non copre un mese preciso. */
export const coverSvg = (
  { serverName, serverOwner }: Pick<CoverConfig, 'serverName' | 'serverOwner'>,
  month?: number
): string => {
  const title = `NOVITÀ SU ${(serverName || 'Plex').toUpperCase()}`;
  const owner = serverOwner ? `il server Plex di ${serverOwner}` : '';
  const when = month === undefined ? 'LE ULTIME ARRIVATE' : monthNames[month].toUpperCase();
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WIDTH} ${HEIGHT}" font-family="Bebas Neue"><defs><linearGradient id="b" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#141b24"/><stop offset="1" stop-color="#2a2113"/></linearGradient><radialGradient id="g" cx="0.85" cy="0.12" r="0.6"><stop offset="0" stop-color="#8a5d08"/><stop offset="1" stop-color="#8a5d08" stop-opacity="0"/></radialGradient></defs><rect width="100%" height="100%" fill="url(#b)"/><rect width="100%" height="100%" fill="url(#g)"/><path d="M322 24l26 16-26 16z" fill="#e5a00d"/><text x="20" y="50" font-size="30" letter-spacing="3" fill="#e5a00d">${when}</text><text x="20" y="${owner ? 124 : 136}" font-size="${fitted(title, 66)}" fill="#fff">${escaped(title)}</text>${owner && `<text x="20" y="160" font-size="19" font-family="Roboto" fill="#e8dcc0">${escaped(owner)}</text>`}</svg>`;
};

/** Le tredici immagini, da pubblicare con il Worker; la prima non nomina nessun mese. */
export const writeRecapCovers = async (
  config: CoverConfig,
  url: string,
  directory: string
): Promise<Record<string, string>> => {
  if (!config.recapChannel) {
    return {};
  }
  mkdirSync(directory, { recursive: true });
  const covers: string[] = [];
  for (const month of [undefined, ...monthNames.keys()]) {
    const image = await png(coverSvg(config, month));
    const name = `${createHash('sha256').update(image).digest('hex').slice(0, 32)}.png`;
    writeFileSync(join(directory, name), image);
    covers.push(`${url}/${name}`);
  }
  // Un solo valore: Cloudflare Free ammette 64 variabili per Worker.
  return { RECAP_COVERS: JSON.stringify(covers) };
};
