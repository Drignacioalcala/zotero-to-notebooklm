import { detectZoteroPage } from '../src/services/zotero/ZoteroPageDetector';

describe('ZoteroPageDetector', () => {
  it('detects user item page', () => {
    const info = detectZoteroPage('https://www.zotero.org/users/1234567/items/ABC123');
    expect(info.pageType).toBe('item');
    expect(info.libraryType).toBe('user');
    expect(info.libraryId).toBe('1234567');
    expect(info.itemKey).toBe('ABC123');
  });

  it('detects group item page', () => {
    const info = detectZoteroPage('https://www.zotero.org/groups/9876543/items/XYZ789');
    expect(info.pageType).toBe('item');
    expect(info.libraryType).toBe('group');
    expect(info.libraryId).toBe('9876543');
    expect(info.itemKey).toBe('XYZ789');
  });

  it('detects collection page', () => {
    const info = detectZoteroPage('https://www.zotero.org/users/1234567/collections/COLL01');
    expect(info.pageType).toBe('collection');
    expect(info.collectionKey).toBe('COLL01');
  });

  it('detects library page', () => {
    const info = detectZoteroPage('https://www.zotero.org/users/1234567/library');
    expect(info.pageType).toBe('library');
  });

  it('returns unknown for unrelated pages', () => {
    const info = detectZoteroPage('https://www.zotero.org/settings/keys');
    expect(info.pageType).toBe('unknown');
  });
});
