import { LocalizedContentMetadata, metadataUnavailable } from '../src/domain/content-metadata';

it('represents available metadata independently from an HTTP response', () => {
  const metadata: LocalizedContentMetadata = {
    status: 'available',
    title: 'La città incantata',
    year: 2001,
    contentType: 'movie',
    acquiredAt: '2026-07-18T12:00:00.000Z',
  };

  expect(metadata).toEqual(expect.objectContaining({ title: 'La città incantata', year: 2001 }));
});

it('represents unavailable metadata without transport diagnostics', () => {
  expect(metadataUnavailable()).toEqual({ status: 'unavailable' });
});
