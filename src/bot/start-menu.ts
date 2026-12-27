import type { ContentType } from '../domain/content-type';

export const startSelection = (data?: string): ContentType | undefined => {
  const match = data?.match(/^start:(movie|series)$/);
  return match?.[1] as ContentType | undefined;
};
