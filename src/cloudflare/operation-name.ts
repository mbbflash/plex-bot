import type { Update } from 'grammy/types';
import { parseAskAction } from '../bot/ask/card';

/** Nome dell'operazione per le misure di CPU: mai testi, ID o altri dati delle persone. */
export const operationName = (update: Update): string => {
  const text = update.message?.text ?? update.channel_post?.text;
  const command = text?.match(/^\/[a-z_]{1,32}/)?.[0];
  if (command) {
    return command;
  }
  if (update.callback_query) {
    const { data } = update.callback_query;
    const ask = parseAskAction(data);
    if (ask) {
      return `pulsante ${ask.verb}${ask.ref ? ` ${ask.ref.type}` : ''}`;
    }
    return `pulsante ${data?.match(/^[a-z][a-z -]{0,31}/i)?.[0] ?? 'altro'}`;
  }
  return update.message ? 'testo' : 'altro';
};
