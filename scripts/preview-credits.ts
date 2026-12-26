import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { creditsFolder, creditsImages } from './credits-images';
import { readConfig } from './deploy-config';
import { reportFailure } from './deploy-telegram';
import { chosenTarget } from './target';

/** Scrive le immagini di `/credits` sul PC, per guardarle prima di pubblicare. */
const main = async () => {
  const { plain, withTmdb } = await creditsImages(readConfig(chosenTarget()));
  mkdirSync(creditsFolder, { recursive: true });
  for (const [name, image] of Object.entries({ 'without-tmdb': plain, 'with-tmdb': withTmdb })) {
    if (image) {
      const file = join(creditsFolder, `${name}.png`);
      writeFileSync(file, image);
      console.log(file);
    }
  }
  if (!withTmdb) {
    console.log('No image with TMDB: add its logo, or configure TMDB');
  }
};

main().catch(reportFailure);
