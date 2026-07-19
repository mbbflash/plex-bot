import type {
  LocalizedContentMetadata,
  LocalizedMetadataProvider,
} from '../domain/content-metadata';
import type { ContentType } from '../domain/content-type';
import type { RequestRecord } from '../domain/request';
import {
  availableMetadata,
  hasCompleteMetadata,
  mergeMissingMetadata,
} from '../domain/request-metadata';
import type { RequestStore } from '../infrastructure/sheet-request-store';

const PAGE_SIZE = 5;

interface EnrichmentDependencies {
  metadata: LocalizedMetadataProvider;
  store: RequestStore;
}

const unavailable = (): LocalizedContentMetadata => ({ status: 'unavailable' });

const findForRow = async (
  row: RequestRecord,
  metadata: LocalizedMetadataProvider
): Promise<LocalizedContentMetadata> => {
  const types: ContentType[] = row.content_type ? [row.content_type] : ['movie', 'series'];
  for (const type of types) {
    try {
      const result = await metadata.find(row.id, type);
      if (availableMetadata(result)) {
        return result;
      }
    } catch {
      // Try the other type for legacy rows; otherwise fall back to the IMDb link.
    }
  }
  return unavailable();
};

const enrichRow = async (
  row: RequestRecord,
  dependencies: EnrichmentDependencies
): Promise<RequestRecord> => {
  if (hasCompleteMetadata(row)) {
    return row;
  }
  const metadata = await findForRow(row, dependencies.metadata);
  if (!availableMetadata(metadata)) {
    return row;
  }
  const update = mergeMissingMetadata(row, metadata);
  try {
    await dependencies.store.updateMetadata(row, update);
  } catch {
    // Display fresh metadata even if best-effort persistence fails.
  }
  return { ...row, ...update };
};

export const enrichVisibleRequestPage = async (
  rows: RequestRecord[],
  dependencies: EnrichmentDependencies
): Promise<RequestRecord[]> =>
  Promise.all(rows.slice(0, PAGE_SIZE).map((row) => enrichRow(row, dependencies)));
