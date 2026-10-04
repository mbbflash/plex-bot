import { readFileSync } from 'node:fs';

it('reserves Lambda time beyond the bounded Matflix status probe', () => {
  const configuration = readFileSync('serverless.yml', 'utf8');

  expect(configuration).toMatch(
    /functions:\s+bot:\s+handler: src\/index\.handler\s+timeout: 12\s+reservedConcurrency: 1\s+events:/
  );
});
