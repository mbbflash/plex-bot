import { generateKeyPairSync } from 'node:crypto';

export const scriptAddress = `https://script.google.com/macros/s/${'A'.repeat(40)}/exec`;
export const answerAddress = 'https://script.googleusercontent.com/macros/echo?user_content_key=x';

export const backupKeys = () => {
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 3072 });
  return {
    publicKey: publicKey.export({ type: 'spki', format: 'der' }).toString('base64'),
    privateKey: privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64'),
    pem: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
  };
};

/** Lo script Google visto dal bot: risponde a ogni POST con un rinvio, poi con il risultato. */
export const googleScript = (
  location = answerAddress,
  answer: () => unknown = () => ({ ok: true })
) => {
  const messages: Record<string, unknown>[] = [];
  const fetcher = jest.fn(async (_url: string, init?: RequestInit) => {
    if (init?.method !== 'POST') {
      return Response.json(answer());
    }
    messages.push(JSON.parse(String(init.body)));
    return new Response(null, { status: 302, headers: { location } });
  });
  return { messages, fetcher, asFetch: fetcher as unknown as typeof fetch };
};
