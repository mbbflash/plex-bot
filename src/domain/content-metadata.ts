import type { ContentType } from './content-type';

export type { ContentType } from './content-type';

export interface AvailableLocalizedContentMetadata {
  status: 'available';
  title: string;
  year?: number;
  contentType: ContentType;
  acquiredAt: string;
}

export interface UnavailableLocalizedContentMetadata {
  status: 'unavailable';
}

export type LocalizedContentMetadata =
  AvailableLocalizedContentMetadata | UnavailableLocalizedContentMetadata;

export interface LocalizedMetadataProvider {
  find(imdbId: string, type: ContentType): Promise<LocalizedContentMetadata>;
  /** Metadati già noti al processo, letti senza chiamate di rete. */
  cached?(imdbId: string, type: ContentType): AvailableLocalizedContentMetadata | undefined;
}

export const metadataUnavailable = (): UnavailableLocalizedContentMetadata => ({
  status: 'unavailable',
});
