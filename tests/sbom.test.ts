import { bundledPackages, markPublished, type Sbom } from '../scripts/sbom-scope';

const lockfile = {
  packages: {
    'node_modules/grammy': { version: '1.0.0' },
    'node_modules/@scope/tool': { version: '2.0.0' },
    'node_modules/grammy/node_modules/ms': { version: '3.0.0' },
    'node_modules/ms': { version: '4.0.0' },
  },
};
const metafile = (inputs: Record<string, number>) => ({
  outputs: {
    'worker.js': {
      inputs: Object.fromEntries(
        Object.entries(inputs).map(([file, bytesInOutput]) => [file, { bytesInOutput }])
      ),
    },
  },
});
const component = (reference: string) => ({
  'bom-ref': reference,
  name: reference.slice(0, reference.lastIndexOf('@')),
  scope: 'optional',
});
const sbom: Sbom = {
  metadata: { component: component('bot@3.0.0') },
  components: ['grammy@1.0.0', '@scope/tool@2.0.0', 'ms@3.0.0', 'ms@4.0.0'].map(component),
};

it('finds the exact copy of each package whose code is published', () => {
  const found = bundledPackages(
    metafile({
      '../src/cloudflare/worker.ts': 10,
      '../node_modules/grammy/out/web.mjs': 10,
      '../node_modules/grammy/node_modules/ms/index.js': 10,
      '../node_modules/@scope/tool/a/b.js': 10,
      '../node_modules/ms/index.js': 0,
    }),
    lockfile
  );
  expect([...found]).toEqual(['grammy@1.0.0', 'ms@3.0.0', '@scope/tool@2.0.0']);
});

it('stops when the bundle and the lockfile do not match', () => {
  expect(() => bundledPackages(metafile({ 'node_modules/new/index.js': 1 }), lockfile)).toThrow(
    'node_modules/new is not in package-lock.json'
  );
  expect(() => bundledPackages(metafile({ 'src/worker.ts': 1 }), lockfile)).toThrow('no packages');
  expect(() => markPublished(sbom, 'bot', new Set(['new@1.0.0']))).toThrow('new@1.0.0');
});

it('separates the published bot from the development tools', () => {
  const folder = {
    ...sbom,
    metadata: { component: { ...component('bot@3.0.0'), name: 'folder' } },
  };
  const result = markPublished(folder, 'bot', new Set(['grammy@1.0.0', 'ms@3.0.0']));
  expect(result.metadata.component.name).toBe('bot');
  expect(result.components.map(({ scope }) => scope)).toEqual([
    'required',
    'excluded',
    'required',
    'excluded',
  ]);
});
