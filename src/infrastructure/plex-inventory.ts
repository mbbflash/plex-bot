import type { PlexEnvironment } from '../config/environment';
import type { ContentType } from '../domain/content-type';
import type { PlexMetadata, PlexSection } from './plex-client';
import { toDate } from './plex-metadata';

export interface InventoryItem {
  ratingKey: string;
  addedAt?: Date;
  libraryId: string;
  libraryTitle: string;
}

export type Inventory = Record<ContentType, Map<string, InventoryItem[]>>;
export interface TimedInventory {
  value: Inventory;
  expiresAt: number;
}

/** Dove tenere l'inventario quando il processo si ferma tra un messaggio e l'altro. */
export interface InventoryStorage {
  load(): string | undefined;
  save(value: string): void;
}

export const inventoryItem = (
  metadata: PlexMetadata,
  libraryId: string,
  sections: Map<string, PlexSection>
): InventoryItem | undefined =>
  metadata.ratingKey
    ? {
        ratingKey: metadata.ratingKey,
        addedAt: toDate(metadata.addedAt),
        libraryId,
        libraryTitle: sections.get(libraryId)?.title ?? libraryId,
      }
    : undefined;

type Row = [
  imdbId: string,
  ratingKey: string,
  libraryId: string,
  library: string,
  addedAt?: number,
];

const rows = (items: Map<string, InventoryItem[]>): Row[] =>
  [...items].flatMap(([imdbId, copies]) =>
    copies.map((item): Row => [
      imdbId,
      item.ratingKey,
      item.libraryId,
      item.libraryTitle,
      item.addedAt?.valueOf(),
    ])
  );

const items = (saved: Row[]): Map<string, InventoryItem[]> => {
  const result = new Map<string, InventoryItem[]>();
  for (const [imdbId, ratingKey, libraryId, libraryTitle, addedAt] of saved) {
    const item = {
      ratingKey,
      libraryId,
      libraryTitle,
      addedAt: typeof addedAt === 'number' ? new Date(addedAt) : undefined,
    };
    const copies = result.get(imdbId);
    if (copies) {
      copies.push(item);
    } else {
      result.set(imdbId, [item]);
    }
  }
  return result;
};

/** Server e librerie da cui viene l'inventario: cambiando la configurazione non vale più. */
export const inventorySource = ({
  machineId,
  movieLibraryIds,
  showLibraryIds,
}: PlexEnvironment): string => JSON.stringify([machineId, movieLibraryIds, showLibraryIds]);

export const saveInventory = (
  storage: InventoryStorage,
  { value, expiresAt }: TimedInventory,
  source: string
) => {
  try {
    storage.save(
      JSON.stringify({ source, expiresAt, movie: rows(value.movie), series: rows(value.series) })
    );
  } catch {
    // È solo una scorciatoia: senza, il prossimo avvio rilegge Plex.
    console.warn('Plex inventory not saved');
  }
};

/** Solo se ancora valido: la durata resta quella decisa quando è stato letto da Plex. */
export const loadInventory = (
  storage: InventoryStorage,
  now: number,
  source: string
): TimedInventory | undefined => {
  try {
    const saved = JSON.parse(storage.load() ?? 'null') as
      { source?: string; expiresAt: number; movie: Row[]; series: Row[] } | undefined;
    return saved && saved.source === source && saved.expiresAt > now
      ? {
          expiresAt: saved.expiresAt,
          value: { movie: items(saved.movie), series: items(saved.series) },
        }
      : undefined;
  } catch {
    return undefined;
  }
};
