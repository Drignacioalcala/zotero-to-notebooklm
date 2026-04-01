/**
 * Detects the type of Zotero web page currently loaded.
 * URL patterns:
 *   Item:        zotero.org/users/{uid}/items/{key}
 *                zotero.org/groups/{gid}/items/{key}
 *   Collection:  zotero.org/users/{uid}/collections/{key}
 *                zotero.org/groups/{gid}/collections/{key}
 */

export type ZoteroPageType = 'item' | 'collection' | 'library' | 'unknown';

export interface ZoteroPageInfo {
  pageType: ZoteroPageType;
  libraryType: 'user' | 'group';
  libraryId: string;
  itemKey?: string;
  collectionKey?: string;
}

const ITEM_RE = /^\/(?:users|groups)\/(\w+)\/(?:library\/)?items\/(\w+)/;
const COLLECTION_RE = /^\/(?:users|groups)\/(\w+)\/collections\/(\w+)/;
const LIBRARY_RE = /^\/(?:users|groups)\/(\w+)(?:\/library)?\/?$/;

export function detectZoteroPage(url: string = location.href): ZoteroPageInfo {
  const parsed = new URL(url);
  const path = parsed.pathname;

  const isGroup = path.startsWith('/groups/');
  const libraryTypeStr: 'user' | 'group' = isGroup ? 'group' : 'user';

  const itemMatch = path.match(ITEM_RE);
  if (itemMatch) {
    return {
      pageType: 'item',
      libraryType: libraryTypeStr,
      libraryId: itemMatch[1],
      itemKey: itemMatch[2],
    };
  }

  const collMatch = path.match(COLLECTION_RE);
  if (collMatch) {
    return {
      pageType: 'collection',
      libraryType: libraryTypeStr,
      libraryId: collMatch[1],
      collectionKey: collMatch[2],
    };
  }

  const libMatch = path.match(LIBRARY_RE);
  if (libMatch) {
    return {
      pageType: 'library',
      libraryType: libraryTypeStr,
      libraryId: libMatch[1],
    };
  }

  return { pageType: 'unknown', libraryType: 'user', libraryId: '' };
}
