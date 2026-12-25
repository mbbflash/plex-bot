import type { InlineKeyboardMarkup, Message, MessageEntity } from 'grammy/types';
import { disabledPlexAvailability } from '../domain/plex-availability';
import { isAdministratorMessage } from './admin-access';
import { authors } from './contact';
import * as template from './templates';
import type { HandlerDependencies } from './types';

export type CreditsDependencies = Pick<
  HandlerDependencies,
  'api' | 'logChannel' | 'plex' | 'tvAttributionLogoUrl' | 'onCloudflare' | 'tmdb'
>;

interface Credit {
  name: string;
  url: string;
  role: string;
}

/** Solo ciò che questa configurazione usa davvero, una riga per ruolo. */
const activeCredits = (deps: CreditsDependencies, tmdbOn: boolean): Credit[] => [
  ...(deps.plex && deps.plex !== disabledPlexAvailability
    ? [{ name: 'Plex', url: 'https://www.plex.tv', role: 'per sapere che cosa si può già vedere' }]
    : []),
  { name: 'IMDb', url: 'https://www.imdb.com', role: 'per riconoscere film e serie' },
  ...(tmdbOn
    ? [
        {
          name: 'TMDB',
          url: 'https://www.themoviedb.org',
          role: 'per le stagioni uscite e i titoli che IMDb non trova',
        },
      ]
    : []),
  ...(deps.onCloudflare
    ? [
        {
          name: 'Cloudflare',
          url: 'https://www.cloudflare.com',
          role: 'per tenere il bot sempre acceso e conservare le richieste',
        },
      ]
    : []),
  { name: 'grammY', url: 'https://grammy.dev', role: 'per parlare con Telegram' },
  {
    name: 'Claude',
    url: 'https://claude.com',
    role: 'di Anthropic, che ha aiutato a scrivere il programma',
  },
];

const disclaimer =
  'Marchi e nomi sono dei rispettivi proprietari, che non sponsorizzano né approvano questo bot.';

/** Un TMDB spento dagli amministratori non è in uso: spariscono la voce, il logo e la frase. */
const usesTmdb = async (deps: CreditsDependencies): Promise<boolean> =>
  !!deps.tvAttributionLogoUrl && (await deps.tmdb?.enabled()) !== false;

const tmdbSwitch = (on: boolean): { note: string; reply_markup: InlineKeyboardMarkup } => ({
  note: on
    ? 'Solo per gli amministratori\nTMDB è attivo.'
    : 'Solo per gli amministratori\nTMDB è disattivato; il bot usa solo IMDb e non sa quali stagioni di una serie sono uscite.',
  reply_markup: {
    inline_keyboard: [
      [{ text: on ? 'Disattiva TMDB' : 'Attiva TMDB', callback_data: on ? 'tm:off' : 'tm:on' }],
    ],
  },
});

/** I link sono entità di Telegram: nessun testo va interpretato come formattazione. */
export const creditsMessage = async (
  deps: CreditsDependencies,
  administrator = false
): Promise<{
  text: string;
  entities: MessageEntity[];
  link_preview_options: { is_disabled: true };
  reply_markup?: InlineKeyboardMarkup;
}> => {
  const tmdbOn = await usesTmdb(deps);
  const entities: MessageEntity[] = [];
  let text = `${template.about()}\n\n`;
  const link = ({ name, url }: { name: string; url: string }) => {
    entities.push({ type: 'text_link', offset: text.length, length: name.length, url });
    text += name;
  };
  authors().forEach((author, index) => {
    text += index ? ' e ' : 'Realizzato da ';
    link(author);
  });
  text += entities.length ? '\n\nIl bot usa\n' : 'Il bot usa\n';
  for (const credit of activeCredits(deps, tmdbOn)) {
    text += '• ';
    link(credit);
    text += `, ${credit.role}\n`;
  }
  text += `\n${disclaimer}`;
  const message = { text, entities, link_preview_options: { is_disabled: true } as const };
  if (!administrator || !deps.tmdb) {
    return message;
  }
  const { note, reply_markup } = tmdbSwitch(tmdbOn);
  return { ...message, text: `${text}\n\n${note}`, reply_markup };
};

/** Logo e frase in inglese sono imposti da TMDB; restano fuori dall'elenco, uguale per tutti. */
export const sendTmdbNotice = async (deps: CreditsDependencies, chat: number): Promise<void> => {
  if (deps.tvAttributionLogoUrl && (await usesTmdb(deps))) {
    await deps.api.sendPhoto(chat, deps.tvAttributionLogoUrl, {
      caption: 'This product uses the TMDB API but is not endorsed or certified by TMDB.',
      disable_notification: true,
    });
  }
};

/** Uguale per tutti; chi amministra il bot trova in fondo anche l'interruttore di TMDB. */
export const sendCredits = async (message: Message, deps: CreditsDependencies): Promise<void> => {
  const administrator = !!deps.tmdb && (await isAdministratorMessage(message, deps));
  const { text, ...options } = await creditsMessage(deps, administrator);
  await deps.api.sendMessage(message.chat.id, text, options);
  await sendTmdbNotice(deps, message.chat.id);
};
