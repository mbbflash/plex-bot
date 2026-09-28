import type { LocalizedMetadataProvider } from '../domain/content-metadata';
import type { ContentType } from '../domain/content-type';
import type { RequestRecord } from '../domain/request';
import { REQUEST_HISTORY_PAGE_SIZE } from '../domain/request-history';
import type { RequestStore } from '../infrastructure/sheet-request-store';
import { completeMissingMetadata } from './metadata-lookup';

interface EnrichmentDependencies {
  metadata: LocalizedMetadataProvider;
  store: RequestStore;
}

// Le righe legacy non hanno il tipo: si provano entrambi.
const candidateTypes = (row: RequestRecord): ContentType[] =>
  row.content_type ? [row.content_type] : ['movie', 'series'];

export const enrichVisibleRequestPage = async (
  rows: RequestRecord[],
  dependencies: EnrichmentDependencies
): Promise<RequestRecord[]> =>
  Promise.all(
    rows
      .slice(0, REQUEST_HISTORY_PAGE_SIZE)
      .map((row) => completeMissingMetadata(row, candidateTypes(row), dependencies))
  );
