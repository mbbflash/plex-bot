export interface PlexGuid {
  id?: string;
}

export interface PlexMetadata {
  ratingKey?: string;
  title?: string;
  year?: number;
  addedAt?: number;
  parentRatingKey?: string;
  parentIndex?: number;
  index?: number;
  guid?: string;
  Guid?: PlexGuid[];
  type?: string;
  duration?: number;
  leafCount?: number;
  originallyAvailableAt?: string;
  Media?: { Part?: { size?: number }[] }[];
  // Solo nella cronologia e tra le visioni in corso.
  viewedAt?: number;
  accountID?: number;
  librarySectionID?: number | string;
  grandparentTitle?: string;
  TranscodeSession?: { videoDecision?: string };
}

export interface MediaContainer<T> {
  machineIdentifier?: string;
  offset?: number;
  size?: number;
  totalSize?: number;
  Metadata?: T[];
  Directory?: PlexSection[];
  Account?: { id?: number; name?: string }[];
}

export interface PlexResponse<T> {
  MediaContainer?: MediaContainer<T>;
}

export interface PlexSection {
  key?: string;
  title?: string;
  type?: string;
}
