/**
 * Thin wrapper around the Zotero Web API v3.
 * All requests are authenticated with the user's API key (stored in settings).
 * Docs: https://www.zotero.org/support/dev/web_api/v3/start
 */
import { ItemMetadata, ZoteroAttachment } from '../../types';
import { createLogger } from '../../utils/Logger';
import { withTimeout } from '../../utils/timeout';

const BASE_URL = 'https://api.zotero.org';
const logger = createLogger('ZoteroAPI');

export class ZoteroApiClient {
  constructor(private apiKey: string) {}

  private headers(): HeadersInit {
    return {
      'Zotero-API-Key': this.apiKey,
      'Zotero-API-Version': '3',
      Accept: 'application/json',
    };
  }

  private async get<T>(path: string): Promise<T> {
    logger.debug(`GET ${path}`);
    const res = await withTimeout(
      fetch(`${BASE_URL}${path}`, { headers: this.headers() }),
      15000,
      `GET ${path}`,
    );
    if (!res.ok) {
      throw new Error(`Zotero API ${res.status}: ${res.statusText} for ${path}`);
    }
    return res.json() as Promise<T>;
  }

  async getItem(
    libraryType: 'user' | 'group',
    libraryId: string,
    itemKey: string,
  ): Promise<ZoteroApiItem> {
    const prefix = libraryType === 'user' ? 'users' : 'groups';
    return this.get<ZoteroApiItem>(`/${prefix}/${libraryId}/items/${itemKey}`);
  }

  async getItemChildren(
    libraryType: 'user' | 'group',
    libraryId: string,
    itemKey: string,
  ): Promise<ZoteroApiItem[]> {
    const prefix = libraryType === 'user' ? 'users' : 'groups';
    return this.get<ZoteroApiItem[]>(`/${prefix}/${libraryId}/items/${itemKey}/children`);
  }

  async getCollectionItems(
    libraryType: 'user' | 'group',
    libraryId: string,
    collectionKey: string,
    limit = 100,
    start = 0,
  ): Promise<ZoteroApiItem[]> {
    const prefix = libraryType === 'user' ? 'users' : 'groups';
    return this.get<ZoteroApiItem[]>(
      `/${prefix}/${libraryId}/collections/${collectionKey}/items/top?limit=${limit}&start=${start}`,
    );
  }

  /** Returns a signed URL to download the attachment file */
  getAttachmentFileUrl(
    libraryType: 'user' | 'group',
    libraryId: string,
    itemKey: string,
  ): string {
    const prefix = libraryType === 'user' ? 'users' : 'groups';
    return `${BASE_URL}/${prefix}/${libraryId}/items/${itemKey}/file?key=${this.apiKey}`;
  }
}

// ─── Raw Zotero API shapes ────────────────────────────────────────────────────

export interface ZoteroApiItem {
  key: string;
  data: ZoteroApiItemData;
}

export interface ZoteroApiItemData {
  key: string;
  itemType: string;
  title?: string;
  creators?: Array<{
    creatorType: string;
    firstName?: string;
    lastName?: string;
    name?: string; // for institutions
  }>;
  date?: string;
  publicationTitle?: string;
  journalAbbreviation?: string;
  DOI?: string;
  url?: string;
  abstractNote?: string;
  extra?: string; // may contain PMID: xxxxx
  // Attachment-specific fields
  contentType?: string;
  linkMode?: 'imported_file' | 'linked_file' | 'imported_url' | 'linked_url';
  parentItem?: string;
  filename?: string;
  md5?: string;
  mtime?: number;
}

// ─── Converters ──────────────────────────────────────────────────────────────

export function toItemMetadata(
  apiItem: ZoteroApiItem,
  libraryType: 'user' | 'group',
  libraryId: string,
): ItemMetadata {
  const d = apiItem.data;

  const authors = (d.creators ?? [])
    .filter((c) => c.creatorType === 'author' || c.creatorType === 'editor')
    .map((c) => (c.lastName ? `${c.lastName}, ${c.firstName ?? ''}`.trim() : (c.name ?? '')));

  const year = d.date ? extractYear(d.date) : null;

  // Extract PMID from the 'extra' field (Zotero stores it as "PMID: 12345678")
  const pmid = d.extra ? extractPmid(d.extra) : null;

  return {
    itemKey: apiItem.key,
    itemType: d.itemType,
    title: d.title ?? '(No title)',
    authors,
    year,
    journal: d.publicationTitle ?? d.journalAbbreviation ?? null,
    doi: d.DOI ? normalizeDoi(d.DOI) : null,
    pmid,
    url: d.url ?? null,
    abstractNote: d.abstractNote ?? null,
    libraryType,
    libraryId,
  };
}

export function toAttachment(apiItem: ZoteroApiItem): ZoteroAttachment {
  const d = apiItem.data;
  return {
    itemKey: apiItem.key,
    title: d.title ?? d.filename ?? 'Attachment',
    contentType: d.contentType ?? '',
    url: d.url ?? null,
    parentKey: d.parentItem ?? '',
  };
}

function extractYear(dateStr: string): string | null {
  const match = dateStr.match(/\b(1[5-9]\d{2}|20\d{2})\b/);
  return match ? match[1] : null;
}

function extractPmid(extra: string): string | null {
  const match = extra.match(/PMID:\s*(\d+)/i);
  return match ? match[1] : null;
}

function normalizeDoi(doi: string): string {
  // Remove leading https://doi.org/ if present
  return doi.replace(/^https?:\/\/(dx\.)?doi\.org\//i, '');
}
