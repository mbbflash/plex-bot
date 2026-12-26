import { GrammyError } from 'grammy';
import type { InlineKeyboardMarkup, Message, MessageEntity } from 'grammy/types';
import { creditedServices, tmdbCredit, tmdbNotice } from '../domain/credits';
import { disabledPlexAvailability } from '../domain/plex-availability';
import { isAdministratorMessage } from './admin-access';
import { authors, maintainer } from './contact';
import * as template from './templates';
import type { HandlerDependencies } from './types';

export type CreditsDependencies = Pick<
  HandlerDependencies,
  'api' | 'logChannel' | 'plex' | 'tvAttributionLogoUrl' | 'onCloudflare' | 'tmdb' | 'creditsImages'
>;

interface Credits {
  text: string;
  entities: MessageEntity[];
  /** Assente se per lo stato attuale non c'è un'immagine: resta il solo testo. */
  image?: string;
  tmdbOn: boolean;
  reply_markup?: InlineKeyboardMarkup;
}

/** Un TMDB spento dagli amministratori non è in uso: spariscono la voce, il logo e la frase. */
const usesTmdb = async (deps: CreditsDependencies): Promise<boolean> =>
  !!deps.tvAttributionLogoUrl && (await deps.tmdb?.enabled()) !== false;

const tmdbSwitch = (on: boolean): InlineKeyboardMarkup => ({
  inline_keyboard: [
    [{ text: on ? 'Disattiva TMDB' : 'Attiva TMDB', callback_data: on ? 'tm:off' : 'tm:on' }],
  ],
});

/** I link sono entità di Telegram: nessun testo va interpretato come formattazione. */
class LinkedText {
  text = '';
  readonly entities: MessageEntity[] = [];

  add(text: string): this {
    this.text += text;
    return this;
  }

  link({ name, url }: { name: string; url?: string }): this {
    if (url) {
      const offset = this.text.length;
      this.entities.push({ type: 'text_link', offset, length: name.length, url });
    }
    return this.add(name);
  }

  /** «A, B e C». */
  list(items: { name: string; url?: string }[]): this {
    items.forEach((item, index) => {
      if (index) {
        this.add(index === items.length - 1 ? ' e ' : ', ');
      }
      this.link(item);
    });
    return this;
  }
}

/** Uguale per tutti; chi amministra il bot trova anche la versione e l'interruttore di TMDB. */
export const creditsMessage = async (
  deps: CreditsDependencies,
  administrator = false
): Promise<Credits> => {
  const tmdbOn = await usesTmdb(deps);
  const body = new LinkedText();
  const people = authors();
  if (people.length) {
    body.add('Realizzato da ').list(people);
    const owner = maintainer();
    if (owner) {
      body.add(', mantenuto da ').link(owner);
    }
    body.add('.\n\n');
  }
  const services = creditedServices({
    plex: !!deps.plex && deps.plex !== disabledPlexAvailability,
    cloudflare: !!deps.onCloudflare,
  });
  body.add('Il bot usa ').list(services.filter(({ url }) => url));
  if (tmdbOn) {
    body.add(', più ').link(tmdbCredit);
    body.add(` per le stagioni uscite di anime e serie TV.\n\n${tmdbNotice}`);
  } else {
    body.add('.');
  }
  if (administrator) {
    body.add(`\n\n${template.about()}`);
  }
  return {
    text: body.text,
    entities: body.entities,
    image: tmdbOn ? deps.creditsImages?.withTmdb : deps.creditsImages?.plain,
    tmdbOn,
    ...(administrator && deps.tmdb && { reply_markup: tmdbSwitch(tmdbOn) }),
  };
};

/** TMDB impone il suo logo: senza l'immagine che lo contiene va mandato a parte. */
export const sendTmdbLogo = async (deps: CreditsDependencies, chat: number): Promise<void> => {
  if (deps.tvAttributionLogoUrl) {
    await deps.api.sendPhoto(chat, deps.tvAttributionLogoUrl, { disable_notification: true });
  }
};

/** `false` se Telegram non riesce a prendere l'immagine: i crediti si mandano come testo. */
const sentAsImage = async (
  deps: CreditsDependencies,
  chat: number,
  { image, text, entities, reply_markup }: Credits
): Promise<boolean> => {
  if (!image) {
    return false;
  }
  try {
    await deps.api.sendPhoto(chat, image, {
      caption: text,
      caption_entities: entities,
      reply_markup,
    });
    return true;
  } catch (error) {
    if (error instanceof GrammyError && error.error_code === 400) {
      return false;
    }
    throw error;
  }
};

export const sendCredits = async (message: Message, deps: CreditsDependencies): Promise<void> => {
  const administrator = await isAdministratorMessage(message, deps);
  const credits = await creditsMessage(deps, administrator);
  const { text, entities, tmdbOn, reply_markup } = credits;
  if (await sentAsImage(deps, message.chat.id, credits)) {
    return;
  }
  await deps.api.sendMessage(message.chat.id, text, {
    entities,
    link_preview_options: { is_disabled: true },
    reply_markup,
  });
  if (tmdbOn) {
    await sendTmdbLogo(deps, message.chat.id);
  }
};

/** Aggiorna il messaggio dov'è; un testo mandato prima delle immagini resta un testo. */
export const editCredits = async (
  deps: CreditsDependencies,
  chat: number,
  messageId: number,
  photo: boolean
): Promise<{ logoShown: boolean }> => {
  const { text, entities, image, reply_markup } = await creditsMessage(deps, true);
  if (photo && image) {
    await deps.api.editMessageMedia(
      chat,
      messageId,
      { type: 'photo', media: image, caption: text, caption_entities: entities },
      { reply_markup }
    );
    return { logoShown: true };
  }
  if (photo) {
    await deps.api.editMessageCaption(chat, messageId, {
      caption: text,
      caption_entities: entities,
      reply_markup,
    });
  } else {
    await deps.api.editMessageText(chat, messageId, text, {
      entities,
      link_preview_options: { is_disabled: true },
      reply_markup,
    });
  }
  return { logoShown: false };
};
