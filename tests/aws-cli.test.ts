jest.mock('node:child_process', () => ({ execFileSync: jest.fn() }));
import { execFileSync } from 'node:child_process';
import { aws } from '../scripts/aws-cli';

afterEach(() => jest.restoreAllMocks());

it.each(['not-json', 'null', '[]'])('sanitizes invalid AWS CLI output %s', (output) => {
  jest.spyOn(console, 'log').mockImplementation(() => {});
  jest.mocked(execFileSync).mockReturnValue(output);
  expect(() => aws('lambda', 'get-function')).toThrow('CLI_ERROR');
});

it('reports only a constrained AWS error code without stderr or credentials', () => {
  const log = jest.spyOn(console, 'log').mockImplementation(() => {});
  jest.mocked(execFileSync).mockImplementation(() => {
    throw { stderr: 'An error occurred (AccessDenied) secret-token', message: 'secret-token' };
  });
  expect(() => aws('lambda', 'get-function')).toThrow(
    'AWS lambda.get-function failed: AccessDenied'
  );
  expect(JSON.stringify(log.mock.calls)).not.toContain('secret-token');
});
