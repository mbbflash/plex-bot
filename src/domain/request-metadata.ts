import type {
  AvailableLocalizedContentMetadata,
  LocalizedContentMetadata,
} from './content-metadata';
import type { RequestRecord } from './request';

export type RequestMetadataUpdate = Partial<
  Pick<RequestRecord, 'title' | 'year' | 'content_type' | 'metadata_updated_at' | 'metadata_source'>
>;

export const metadataToRequestUpdate = (
  metadata: AvailableLocalizedContentMetadata
): RequestMetadataUpdate => {
  const update: RequestMetadataUpdate = {
    title: metadata.title,
    content_type: metadata.contentType,
    metadata_updated_at: metadata.acquiredAt,
    metadata_source: 'imdb',
  };
  if (metadata.year !== undefined) {
    update.year = String(metadata.year);
  }
  return update;
};

export const mergeMissingMetadata = (
  row: RequestRecord,
  metadata: AvailableLocalizedContentMetadata
): RequestMetadataUpdate => {
  if (row.metadata_source !== 'imdb') {
    return metadataToRequestUpdate(metadata);
  }
  const update: RequestMetadataUpdate = {
    metadata_updated_at: metadata.acquiredAt,
    metadata_source: 'imdb',
  };
  if (!row.title) {
    update.title = metadata.title;
  }
  if (!row.year && metadata.year !== undefined) {
    update.year = String(metadata.year);
  }
  if (!row.content_type) {
    update.content_type = metadata.contentType;
  }
  return update;
};

export const hasImdbMetadata = (row: RequestRecord): boolean =>
  row.metadata_source === 'imdb' &&
  Boolean(row.title && row.content_type && row.metadata_updated_at);

export const availableMetadata = (
  metadata: LocalizedContentMetadata
): metadata is AvailableLocalizedContentMetadata => metadata.status === 'available';
