import { mergeMissingMetadata, metadataToRequestUpdate } from '../src/domain/request-metadata';

const metadata = {
  status: 'available' as const,
  title: 'Matrix',
  contentType: 'movie' as const,
  acquiredAt: '2026-07-18T12:00:00.000Z',
};

it('omits unavailable optional values from new Sheet rows', () => {
  expect(metadataToRequestUpdate(metadata)).toEqual({
    title: 'Matrix',
    content_type: 'movie',
    metadata_updated_at: '2026-07-18T12:00:00.000Z',
    metadata_source: 'imdb',
  });
  expect(metadataToRequestUpdate(metadata)).not.toHaveProperty('year');
});

it('updates only missing metadata fields on an existing row', () => {
  expect(
    mergeMissingMetadata(
      {
        id: 'imdb.com/title/tt0133093',
        madeby: 'alice',
        users: '7',
        timestamp: 'created',
        title: 'Titolo già presente',
        content_type: 'movie',
        metadata_source: 'imdb',
      },
      { ...metadata, year: 1999 }
    )
  ).toEqual({
    year: '1999',
    metadata_updated_at: '2026-07-18T12:00:00.000Z',
    metadata_source: 'imdb',
  });
});
