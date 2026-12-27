/** Una risposta fuori misura, anche compressa, non deve esaurire la memoria del bot. */
export class OversizedBodyError extends Error {
  constructor() {
    super('Response body too large');
  }
}

/** Legge il testo di una risposta fermandosi appena supera il limite. */
export const boundedText = async (response: Response, maxBytes: number): Promise<string> => {
  const reader = response.body?.getReader();
  if (!reader) {
    return '';
  }
  const decoder = new TextDecoder();
  let size = 0;
  let text = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) {
      return text + decoder.decode();
    }
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel().catch(() => {});
      throw new OversizedBodyError();
    }
    text += decoder.decode(value, { stream: true });
  }
};
