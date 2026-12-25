import { crc32, deflateRawSync } from 'node:zlib';
import { build, type BuildOptions } from 'esbuild';

/** Archivio zip minimo: evita una dipendenza e funziona uguale su Windows, macOS e Linux. */
export const zipFiles = (files: { name: string; content: Uint8Array }[]): Buffer => {
  const locals: Buffer[] = [];
  const entries: Buffer[] = [];
  let offset = 0;
  for (const { name, content } of files) {
    const path = Buffer.from(name);
    const data = deflateRawSync(content);
    const common = Buffer.alloc(26);
    common.writeUInt16LE(20, 0);
    common.writeUInt16LE(8, 4);
    // 1 gennaio 1980: lo stesso codice produce sempre lo stesso archivio.
    common.writeUInt16LE(0x21, 8);
    common.writeUInt32LE(crc32(content), 10);
    common.writeUInt32LE(data.length, 14);
    common.writeUInt32LE(content.length, 18);
    common.writeUInt16LE(path.length, 22);
    const local = Buffer.concat([Buffer.from('PK\x03\x04'), common, path, data]);
    const tail = Buffer.alloc(14);
    // Permessi di lettura Unix, che Lambda richiede per aprire il file.
    tail.writeUInt32LE((0o100644 << 16) >>> 0, 6);
    tail.writeUInt32LE(offset, 10);
    entries.push(
      Buffer.concat([Buffer.from('PK\x01\x02'), Buffer.from([20, 3]), common, tail, path])
    );
    locals.push(local);
    offset += local.length;
  }
  const directory = Buffer.concat(entries);
  const end = Buffer.alloc(18);
  end.writeUInt16LE(files.length, 4);
  end.writeUInt16LE(files.length, 6);
  end.writeUInt32LE(directory.length, 8);
  end.writeUInt32LE(offset, 12);
  return Buffer.concat([...locals, directory, Buffer.from('PK\x05\x06'), end]);
};

export const bundleOptions = {
  bundle: true,
  // node-fetch, usato da grammY, riconosce AbortSignal dal nome della classe.
  keepNames: true,
  platform: 'node',
  target: 'node24',
  write: false,
  logLevel: 'error',
} satisfies BuildOptions;

export const packageBot = async (): Promise<Buffer> => {
  const { outputFiles } = await build({
    ...bundleOptions,
    entryPoints: ['src/index.ts', 'src/recovery-clock.ts'],
    outdir: 'dist',
  });
  return zipFiles(
    outputFiles.map((file) => ({
      name: file.path.split(/[\\/]/).at(-1)!,
      content: file.contents,
    }))
  );
};
