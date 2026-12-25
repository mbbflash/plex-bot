import type { MessageEntity } from 'grammy/types';
import { disabledPlexAvailability } from '../domain/plex-availability';
import * as template from './templates';
import type { HandlerDependencies } from './types';

type AboutDependencies = Pick<
  HandlerDependencies,
  'api' | 'plex' | 'tvAttributionLogoUrl' | 'onCloudflare' | 'tmdb'
>;

interface Credit {
  name: string;
  url: string;
  role: string;
}

/** Solo ciò che questa configurazione usa davvero, una riga per ruolo. */
const activeCredits = (deps: AboutDependencies): Credit[] => [
  ...(deps.plex && deps.plex !== disabledPlexAvailability
    ? [{ name: 'Plex', url: 'https://www.plex.tv', role: 'per sapere che cosa si può già vedere' }]
    : []),
  { name: 'IMDb', url: 'https://www.imdb.com', role: 'per riconoscere film e serie' },
  ...(deps.tvAttributionLogoUrl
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

/** I link sono entità di Telegram: nessun testo va interpretato come formattazione. */
export const aboutMessage = (
  deps: AboutDependencies
): { text: string; entities: MessageEntity[] } => {
  const entities: MessageEntity[] = [];
  let text = `${template.about()}\n\nIl bot usa\n`;
  for (const { name, url, role } of activeCredits(deps)) {
    text += '• ';
    entities.push({ type: 'text_link', offset: text.length, length: name.length, url });
    text += `${name}, ${role}\n`;
  }
  return { text: `${text}\n${disclaimer}`, entities };
};

export const sendAbout = async (deps: AboutDependencies, chat: number): Promise<void> => {
  // Un TMDB spento dagli amministratori non è in uso: spariscono la voce, il logo e la frase.
  const logo = (await deps.tmdb?.enabled()) === false ? undefined : deps.tvAttributionLogoUrl;
  const { text, entities } = aboutMessage({ ...deps, tvAttributionLogoUrl: logo });
  await deps.api.sendMessage(chat, text, {
    entities,
    link_preview_options: { is_disabled: true },
  });
  // Logo e frase in inglese sono imposti da TMDB; restano fuori dall'elenco, uguale per tutti.
  if (logo) {
    await deps.api.sendPhoto(chat, logo, {
      caption: 'This product uses the TMDB API but is not endorsed or certified by TMDB.',
      disable_notification: true,
    });
  }
};
