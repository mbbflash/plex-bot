import { resolve } from 'node:path';
import { InputFile } from 'grammy';
import type { TelegramApi } from './types';

export const TMDB_URL = 'https://www.themoviedb.org';
export const IMDB_URL = 'https://www.imdb.com';
export const PLEX_URL = 'https://www.plex.tv';
export const TMDB_ATTRIBUTION_NOTICE =
  'This product uses TMDB and the TMDB APIs but is not endorsed, certified, or otherwise approved by TMDB.';

export const CREDITS_CAPTION = `Crediti e servizi utilizzati

IMDb — ricerca dei titoli e identificativi dei contenuti.
${IMDB_URL}

Plex — verifica della disponibilità nella libreria multimediale.
${PLEX_URL}

TMDB — metadati localizzati dei contenuti.
${TMDB_URL}

${TMDB_ATTRIBUTION_NOTICE}`;

const logoFile = (): InputFile =>
  new InputFile(resolve('assets/tmdb/blue-short.svg'), 'tmdb-blue-short.svg');

export const sendProjectCredits = async (api: TelegramApi, chatId: number): Promise<void> => {
  await api.sendDocument(chatId, logoFile(), {
    caption: CREDITS_CAPTION,
    reply_markup: {
      inline_keyboard: [
        [{ text: 'Visita IMDb', url: IMDB_URL }],
        [{ text: 'Visita Plex', url: PLEX_URL }],
        [{ text: 'Visita TMDB', url: TMDB_URL }],
      ],
    },
  });
};
