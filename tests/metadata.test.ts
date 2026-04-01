import { toItemMetadata, toAttachment, ZoteroApiItem } from '../src/services/zotero/ZoteroApiClient';

function makeApiItem(overrides: Partial<ZoteroApiItem['data']> = {}): ZoteroApiItem {
  return {
    key: 'ABC123',
    data: {
      key: 'ABC123',
      itemType: 'journalArticle',
      title: 'Test Article',
      creators: [
        { creatorType: 'author', firstName: 'John', lastName: 'Smith' },
        { creatorType: 'author', firstName: 'Jane', lastName: 'Doe' },
        { creatorType: 'editor', firstName: 'Ed', lastName: 'Editor' },
      ],
      date: '2023-05-15',
      publicationTitle: 'Nature',
      DOI: '10.1038/test-doi',
      url: 'https://example.com',
      abstractNote: 'This is the abstract.',
      extra: 'PMID: 12345678\nPMCID: PMC9876543',
      ...overrides,
    },
  };
}

describe('toItemMetadata', () => {
  it('parses basic metadata correctly', () => {
    const meta = toItemMetadata(makeApiItem(), 'user', '999');
    expect(meta.itemKey).toBe('ABC123');
    expect(meta.title).toBe('Test Article');
    expect(meta.year).toBe('2023');
    expect(meta.journal).toBe('Nature');
    expect(meta.doi).toBe('10.1038/test-doi');
    expect(meta.libraryType).toBe('user');
    expect(meta.libraryId).toBe('999');
  });

  it('extracts author last names correctly', () => {
    const meta = toItemMetadata(makeApiItem(), 'user', '1');
    expect(meta.authors).toEqual(['Smith, John', 'Doe, Jane', 'Editor, Ed']);
  });

  it('extracts PMID from extra field', () => {
    const meta = toItemMetadata(makeApiItem(), 'user', '1');
    expect(meta.pmid).toBe('12345678');
  });

  it('returns null PMID when not in extra', () => {
    const meta = toItemMetadata(makeApiItem({ extra: 'Some other info' }), 'user', '1');
    expect(meta.pmid).toBeNull();
  });

  it('strips doi.org prefix from DOI', () => {
    const meta = toItemMetadata(
      makeApiItem({ DOI: 'https://doi.org/10.1234/test' }),
      'user',
      '1',
    );
    expect(meta.doi).toBe('10.1234/test');
  });

  it('handles missing fields gracefully', () => {
    const meta = toItemMetadata(
      makeApiItem({ title: undefined, creators: [], date: undefined, DOI: undefined }),
      'user',
      '1',
    );
    expect(meta.title).toBe('(No title)');
    expect(meta.authors).toEqual([]);
    expect(meta.year).toBeNull();
    expect(meta.doi).toBeNull();
  });

  it('handles institutional authors (name only)', () => {
    const meta = toItemMetadata(
      makeApiItem({ creators: [{ creatorType: 'author', name: 'WHO' }] }),
      'user',
      '1',
    );
    expect(meta.authors).toEqual(['WHO']);
  });
});

describe('toAttachment', () => {
  it('converts attachment item correctly', () => {
    const item: ZoteroApiItem = {
      key: 'ATT1',
      data: {
        key: 'ATT1',
        itemType: 'attachment',
        title: 'Full Text PDF',
        contentType: 'application/pdf',
        parentItem: 'ABC123',
        linkMode: 'imported_file',
      },
    };
    const att = toAttachment(item);
    expect(att.itemKey).toBe('ATT1');
    expect(att.contentType).toBe('application/pdf');
    expect(att.parentKey).toBe('ABC123');
  });
});
