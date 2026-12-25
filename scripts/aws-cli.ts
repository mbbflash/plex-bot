import { execFileSync } from 'node:child_process';

export class CheckFailure extends Error {}
export function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new CheckFailure(message);
  }
}

let region = 'eu-central-1';

/** La produzione sta a Francoforte; lo staging dove AWS colloca il suo account. */
export const useRegion = (value: string): void => {
  region = value;
};

/** Only operation names and constrained error codes may reach logs. Never retain stderr. */
export const awsText = (service: string, ...args: string[]): string => {
  console.log(JSON.stringify({ checking: `${service}.${args[0]}` }));
  try {
    return execFileSync('aws', [service, ...args, '--region', region, '--output', 'json'], {
      encoding: 'utf8',
      maxBuffer: 32 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch (error) {
    const stderr = String((error as { stderr?: unknown }).stderr ?? '');
    const code = stderr.match(/An error occurred \(([A-Za-z0-9]{1,80})\)/)?.[1] ?? 'CLI_ERROR';
    throw new CheckFailure(`AWS ${service}.${args[0]} failed: ${code}`);
  }
};

export const aws = <Value = Record<string, unknown>>(service: string, ...args: string[]): Value => {
  const text = awsText(service, ...args);
  try {
    const value: unknown = JSON.parse(text || '{}');
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      return value as Value;
    }
  } catch {
    // Il contenuto non va nei log: potrebbe contenere dati della configurazione.
  }
  throw new CheckFailure(`AWS ${service}.${args[0]} failed: CLI_ERROR`);
};
