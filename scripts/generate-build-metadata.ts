import { writeFileSync } from 'node:fs';
import { buildMetadataSource, git } from './build-metadata';

if (git('rev-parse', '--is-shallow-repository') !== 'false') {
  throw new Error('Build metadata requires full git history');
}
writeFileSync(
  'src/domain/app-build.ts',
  buildMetadataSource(git('rev-list', '--count', 'HEAD'), new Date())
);
