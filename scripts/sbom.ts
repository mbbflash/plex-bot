import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { assert } from './checks';
import { wranglerCommand } from './cloudflare-cli';
import {
  bundledPackages,
  markPublished,
  type Lockfile,
  type Metafile,
  type Sbom,
} from './sbom-scope';
import { production } from './target';

const readJson = <T>(file: string) => JSON.parse(readFileSync(file, 'utf8')) as T;

const run = (args: string[], failure: string): string => {
  const { status, stdout } = spawnSync(process.execPath, args, {
    encoding: 'utf8',
    env: { ...process.env, WRANGLER_SEND_METRICS: 'false', WRANGLER_HIDE_BANNER: 'true' },
    maxBuffer: 32 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  assert(status === 0, failure);
  return stdout;
};

/** Tutto il lockfile, compresi i pacchetti per gli altri sistemi operativi. */
const npmSbom = (): Sbom => {
  // Su Windows npm è un file .cmd: si avvia con Node il file che npm stesso indica.
  const npm = process.env.npm_execpath;
  assert(npm, 'Start this command with: npm run sbom');
  const options = ['--package-lock-only', '--sbom-format', 'cyclonedx'];
  const output = run(
    [npm, 'sbom', ...options, '--sbom-type', 'application'],
    'npm did not produce the SBOM; the reason is printed above'
  );
  return JSON.parse(output) as Sbom;
};

/** Prepara il Worker come per la pubblicazione, senza account e senza pubblicare nulla. */
const bundle = (): Metafile => {
  const directory = mkdtempSync(join(tmpdir(), 'plex-bot-'));
  try {
    const metafile = join(directory, 'meta.json');
    const options = ['--dry-run', '--config', production.config, '--outdir', directory];
    run(
      wranglerCommand(['deploy', ...options, '--metafile', metafile]),
      'Wrangler did not build the Worker; the reason is printed above'
    );
    return readJson<Metafile>(metafile);
  } finally {
    rmSync(directory, { recursive: true });
  }
};

const { name, version } = readJson<{ name: string; version: string }>('package.json');
const published = bundledPackages(bundle(), readJson<Lockfile>('package-lock.json'));
const sbom = markPublished(npmSbom(), name, published);
const file = `${name}-${version}.cdx.json`;
writeFileSync(file, `${JSON.stringify(sbom, null, 2)}\n`);
console.log(
  `${file}: ${published.size} components in the published bot, ${sbom.components.length - published.size} left out of it`
);
