/**
 * Generates clean, filesystem-safe PDF filenames from item metadata.
 * Format: YYYY_FirstAuthor_ShortTitle_DOI.pdf
 */
import { ItemMetadata } from '../../types';

const MAX_TITLE_LENGTH = 60;
const MAX_TOTAL_LENGTH = 200;

/** Characters that are invalid in common filesystems */
const INVALID_CHARS_RE = /[<>:"/\\|?*\x00-\x1f]/g;
/** Collapse runs of whitespace or underscores */
const MULTI_SPACE_RE = /[\s_]+/g;

export class FileNamingService {
  /**
   * Builds a filename for the given item.
   * Example: 2023_Smith_EffectOfSleepOnMemory_10.1001-jama.2023.1234.pdf
   */
  buildFilename(meta: ItemMetadata): string {
    const year = meta.year ?? 'nd';
    const author = this.extractFirstAuthorLastName(meta.authors);
    const title = this.shortenTitle(meta.title);
    const identifier = this.buildIdentifier(meta);

    const base = [year, author, title, identifier]
      .filter(Boolean)
      .join('_');

    const safe = this.sanitize(base);
    const truncated = safe.slice(0, MAX_TOTAL_LENGTH);
    return `${truncated}.pdf`;
  }

  private extractFirstAuthorLastName(authors: string[]): string {
    if (!authors.length) return 'UnknownAuthor';
    const first = authors[0];
    // Format is "LastName, FirstName" or just "LastName"
    const lastName = first.split(',')[0].trim();
    return this.sanitizeSegment(lastName) || 'UnknownAuthor';
  }

  private shortenTitle(title: string): string {
    if (!title) return 'UntitledItem';
    // Convert to title-case words, strip stop words, join with camelCase
    const words = title
      .replace(/[^a-zA-Z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter(Boolean)
      .filter((w) => !STOP_WORDS.has(w.toLowerCase()))
      .slice(0, 8) // max 8 meaningful words
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase());

    const joined = words.join('');
    return joined.slice(0, MAX_TITLE_LENGTH) || 'UntitledItem';
  }

  private buildIdentifier(meta: ItemMetadata): string {
    if (meta.doi) {
      // Replace slashes with hyphens so the filename is safe
      return meta.doi.replace(/\//g, '-');
    }
    if (meta.pmid) return `PMID${meta.pmid}`;
    return meta.itemKey;
  }

  private sanitizeSegment(s: string): string {
    return s.replace(INVALID_CHARS_RE, '').replace(MULTI_SPACE_RE, '_').trim();
  }

  private sanitize(s: string): string {
    return s
      .replace(INVALID_CHARS_RE, '_')
      .replace(MULTI_SPACE_RE, '_')
      .replace(/^_+|_+$/g, '') // trim leading/trailing underscores
      .trim();
  }
}

const STOP_WORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for',
  'of', 'with', 'by', 'from', 'up', 'as', 'is', 'are', 'was', 'were',
  'be', 'been', 'being', 'have', 'has', 'had', 'do', 'does', 'did',
  'its', 'it', 'this', 'that', 'these', 'those',
]);
