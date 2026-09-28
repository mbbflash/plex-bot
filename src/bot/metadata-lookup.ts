import {
  LocalizedContentMetadata,
  LocalizedMetadataProvider,
  metadataUnavailable,
} from '../domain/content-metadata';
import type { ContentType } from '../domain/content-type';
import type { RequestRecord } from '../domain/request';
import {
  availableMetadata,
  hasCompleteMetadata,
  mergeMissingMetadata,
} from '../domain/request-metadata';
import type { RequestStore } from '../infrastructure/sheet-request-store';

interface MetadataDependencies {
  metadata: LocalizedMetadataProvider;
  store: RequestStore;
}

/** Prova i tipi in ordine; un errore del provider equivale a metadati non disponibili. */
export const findMetadata = async (
  provider: LocalizedMetadataProvider,
  imdbId: string,
  types: ContentType[]
): Promise<LocalizedContentMetadata> => {
  for (const type of types) {
    try {
      const result = await provider.find(imdbId, type);
      if (availableMetadata(result)) {
        return result;
      }
    } catch {
      // Si prova il tipo successivo; senza risultati resta il link IMDb.
    }
  }
  return metadataUnavailable();
};

/**
 * Completa i metadati mancanti di una riga e li salva in modo best-effort: un errore di scrittura
 * non impedisce di mostrare i metadati appena letti né di proseguire il flusso.
 */
export const completeMissingMetadata = async (
  row: RequestRecord,
  types: ContentType[],
  dependencies: MetadataDependencies
): Promise<RequestRecord> => {
  if (hasCompleteMetadata(row)) {
    return row;
  }
  const metadata = await findMetadata(dependencies.metadata, row.id, types);
  if (!availableMetadata(metadata)) {
    return row;
  }
  const update = mergeMissingMetadata(row, metadata);
  try {
    await dependencies.store.updateMetadata(row, update);
  } catch {
    // Persistenza best-effort.
  }
  return { ...row, ...update };
};
