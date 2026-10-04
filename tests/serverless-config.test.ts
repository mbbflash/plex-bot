import { readFileSync } from 'node:fs';

it('reserves Lambda time beyond the bounded Matflix status probe', () => {
  const configuration = readFileSync('serverless.yml', 'utf8');

  expect(configuration).toMatch(
    /functions:\s+bot:\s+handler: src\/index\.handler\s+timeout: 12\s+reservedConcurrency: 1\s+events:/
  );
  expect(configuration).toMatch(/rate: rate\(30 minutes\)\s+input:\s+task: recover-request-logs/);
  expect(configuration).toContain('Type: AWS::CloudWatch::Alarm');
  expect(configuration).toContain('MetricName: Failed');
  expect(configuration).toContain('MetricName: RecoveryError');
});
