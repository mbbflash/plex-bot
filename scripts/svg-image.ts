import { readFileSync } from 'node:fs';
import { initWasm, Resvg } from '@resvg/resvg-wasm';

const PIXELS = 1348;

export const escaped = (text: string) =>
  text.replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);

const fontFiles = [
  '@expo-google-fonts/roboto/400Regular/Roboto_400Regular.ttf',
  '@expo-google-fonts/roboto/500Medium/Roboto_500Medium.ttf',
  '@expo-google-fonts/bebas-neue/400Regular/BebasNeue_400Regular.ttf',
];

let ready: Promise<void> | undefined;
/** Disegna un SVG largo quanto una foto a schermo intero sul telefono. */
export const png = async (svg: string): Promise<Buffer> => {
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
