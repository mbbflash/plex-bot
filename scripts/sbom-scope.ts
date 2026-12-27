import { assert } from './checks';

interface Component {
  'bom-ref': string;
  name: string;
  scope?: string;
}

/** Le parti usate di un documento CycloneDX; il resto passa invariato. */
export interface Sbom {
  metadata: { component: Component };
  components: Component[];
}

export interface Metafile {
  outputs: Record<string, { inputs: Record<string, { bytesInOutput: number }> }>;
}

export interface Lockfile {
  packages: Record<string, { version?: string }>;
}

const packagePath = /node_modules\/(?:.*\/node_modules\/)?(@[^/]+\/[^/]+|[^/]+)/;

/** I pacchetti, come `nome@versione`, con almeno un byte nel codice pubblicato. */
export const bundledPackages = ({ outputs }: Metafile, { packages }: Lockfile): Set<string> => {
  const files = Object.values(outputs)
    .flatMap(({ inputs }) => Object.entries(inputs))
    .filter(([, { bytesInOutput }]) => bytesInOutput > 0);
  const found = new Set<string>();
  for (const [file] of files) {
    const match = file.match(packagePath);
    if (match) {
      const version = packages[match[0]]?.version;
      assert(version, `${match[0]} is not in package-lock.json; run: npm ci`);
      found.add(`${match[1]}@${version}`);
    }
  }
  assert(found.size, 'The published bot contains no packages; the bundle was not read correctly');
  return found;
};

/**
 * In CycloneDX `required` è ciò che gira e `excluded` ciò che non viene distribuito. npm da solo
 * non basta: non sa quali dipendenze restano fuori dal Worker né quali strumenti vi entrano.
 */
export const markPublished = (sbom: Sbom, name: string, published: Set<string>): Sbom => {
  const listed = new Set(sbom.components.map((component) => component['bom-ref']));
  const missing = [...published].filter((reference) => !listed.has(reference));
  assert(!missing.length, `The npm SBOM does not list: ${missing.join(', ')}`);
  return {
    ...sbom,
    // npm usa il nome della cartella, che cambia da un computer all'altro.
    metadata: { ...sbom.metadata, component: { ...sbom.metadata.component, name } },
    components: sbom.components.map((component) => ({
      ...component,
      scope: published.has(component['bom-ref']) ? 'required' : 'excluded',
    })),
  };
};
