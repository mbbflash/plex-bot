import type { ContentType } from '../domain/content-metadata';

export const startMenuOptions = () => ({
  parse_mode: 'MarkdownV2' as const,
  reply_markup: {
    inline_keyboard: [
      [
        { text: 'Film', callback_data: 'start:movie' },
        { text: 'Serie TV', callback_data: 'start:series' },
      ],
      [{ text: 'Crediti', callback_data: 'credits' }],
    ],
  },
});

export const startSelection = (data?: string): ContentType | undefined => {
  const match = data?.match(/^start:(movie|series)$/);
  return match?.[1] as ContentType | undefined;
};

export const searchQuestion = (type: ContentType): string =>
  type === 'movie' ? 'Ok, qual è il titolo del film?' : 'Ok, qual è il titolo della serie TV?';
