import { resolve } from 'node:path';
import { InputFile } from 'grammy';
import type { TelegramApi } from './types';

export const TMDB_URL = 'https://www.themoviedb.org';
export const TMDB_ATTRIBUTION_NOTICE =
  'This product uses TMDB and the TMDB APIs but is not endorsed, certified, or otherwise approved by TMDB.';

export const TMDB_CREDITS_CAPTION = `Metadati localizzati forniti da TMDB.
${TMDB_URL}

${TMDB_ATTRIBUTION_NOTICE}`;

const logoFile = (): InputFile =>
  new InputFile(resolve('assets/tmdb/blue-short.svg'), 'tmdb-blue-short.svg');

export const sendTmdbCredits = async (api: TelegramApi, chatId: number): Promise<void> => {
  await api.sendDocument(chatId, logoFile(), {
    caption: TMDB_CREDITS_CAPTION,
    reply_markup: {
      inline_keyboard: [[{ text: 'Visita TMDB', url: TMDB_URL }]],
    },
  });
};
