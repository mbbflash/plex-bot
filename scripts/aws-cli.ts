import { execFileSync } from 'node:child_process';

export class CheckFailure extends Error {}
export function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new CheckFailure(message);
  }
}

/** Only operation names and constrained error codes may reach logs. Never retain stderr. */
export const aws = <Value = Record<string, unknown>>(service: string, ...args: string[]): Value => {
  console.log(JSON.stringify({ checking: `${service}.${args[0]}` }));
  try {
    const value: unknown = JSON.parse(
      execFileSync('aws', [service, ...args, '--region', 'eu-central-1', '--output', 'json'], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
      }) || '{}'
    );
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      throw new Error('Invalid AWS JSON response');
    }
    return value as Value;
  } catch (error) {
    const stderr = String((error as { stderr?: unknown }).stderr ?? '');
    const code = stderr.match(/An error occurred \(([A-Za-z0-9]{1,80})\)/)?.[1] ?? 'CLI_ERROR';
    throw new CheckFailure(`AWS ${service}.${args[0]} failed: ${code}`);
  }
};
