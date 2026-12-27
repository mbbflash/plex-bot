import type { Transformer } from 'grammy';
import type { Message } from 'grammy/types';

/**
 * Nei canali i messaggi escono a nome del canale: quando due bot ne condividono uno,
 * l'ultima riga dice chi ha scritto. In fondo non sposta la formattazione del testo.
 */
export const labelChannelMessages =
  (channel: string, label: string): Transformer =>
  (previous, method, payload, signal) => {
    const fields = payload as Record<string, unknown>;
    if (String(fields.chat_id) !== channel) {
      return previous(method, payload, signal);
    }
    const labelled = ['text', 'caption'].flatMap((name) =>
      typeof fields[name] === 'string' ? [[name, `${fields[name]}\n\nBot: ${label}`]] : []
    );
    return previous(method, { ...payload, ...Object.fromEntries(labelled) }, signal);
  };

/** In un canale condiviso risponde solo il bot nominato, ad esempio `/utenti@nome_del_bot`. */
export const isAddressedTo = (post: Pick<Message, 'text'>, username?: string): boolean =>
  username !== undefined &&
  post.text?.match(/^\/\w+@(\w+)/)?.[1].toLowerCase() === username.toLowerCase();
