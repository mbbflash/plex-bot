const { execFileSync } = require('child_process');
const { existsSync, statSync } = require('fs');
const path = require('path');

const KIBIBYTE = 1024;
const TEXT_FILE_LIMIT = 50 * KIBIBYTE;
const OTHER_FILE_LIMIT = 250 * KIBIBYTE;
const TEXT_EXTENSIONS = new Set(['.css', '.html', '.js', '.json', '.md', '.ts', '.yml', '.yaml']);
const GENERATED_FILES = new Set(['package-lock.json']);

// Git è la fonte dei file da controllare: output e dipendenze locali restano esclusi.
function gitFiles(args) {
  return execFileSync('git', args, { encoding: 'utf8' }).split('\0').filter(Boolean);
}

function selectedFiles(args) {
  if (args.includes('--all')) {
    return gitFiles(['ls-files', '-z']);
  }

  if (args.includes('--staged')) {
    return gitFiles(['diff', '--cached', '--name-only', '--diff-filter=ACMR', '-z']);
  }

  return args;
}

// I file di testo hanno un limite più stretto per preservare leggibilità e manutenibilità.
function limitFor(file) {
  return TEXT_EXTENSIONS.has(path.extname(file).toLowerCase()) ? TEXT_FILE_LIMIT : OTHER_FILE_LIMIT;
}

const oversizedFiles = selectedFiles(process.argv.slice(2))
  .map((file) => path.relative(process.cwd(), path.resolve(file)))
  .filter((file) => !GENERATED_FILES.has(file) && existsSync(file))
  .map((file) => ({ file, limit: limitFor(file), size: statSync(file).size }))
  .filter(({ limit, size }) => size > limit);

if (oversizedFiles.length > 0) {
  console.error('File-size limits exceeded:');
  for (const { file, limit, size } of oversizedFiles) {
    console.error(`- ${file}: ${size} bytes (limit: ${limit} bytes)`);
  }
  process.exitCode = 1;
}
