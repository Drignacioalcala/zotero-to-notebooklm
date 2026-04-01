import { FileNamingService } from '../src/services/naming/FileNamingService';
import { ItemMetadata } from '../src/types';

const service = new FileNamingService();

function meta(overrides: Partial<ItemMetadata> = {}): ItemMetadata {
  return {
    itemKey: 'ABC123',
    itemType: 'journalArticle',
    title: 'The Effect of Sleep on Memory Consolidation',
    authors: ['Smith, John', 'Doe, Jane'],
    year: '2023',
    journal: 'Nature',
    doi: '10.1038/s41586-023-0001-2',
    pmid: null,
    url: null,
    abstractNote: null,
    libraryType: 'user',
    libraryId: '1234567',
    ...overrides,
  };
}

describe('FileNamingService', () => {
  it('builds a standard filename with all fields', () => {
    const name = service.buildFilename(meta());
    expect(name).toMatch(/^2023_Smith_/);
    expect(name).toMatch(/\.pdf$/);
    expect(name).not.toMatch(/[<>:"/\\|?*]/); // no invalid chars
  });

  it('uses "nd" when year is null', () => {
    const name = service.buildFilename(meta({ year: null }));
    expect(name).toMatch(/^nd_/);
  });

  it('uses "UnknownAuthor" when authors array is empty', () => {
    const name = service.buildFilename(meta({ authors: [] }));
    expect(name).toMatch(/UnknownAuthor/);
  });

  it('falls back to PMID when no DOI', () => {
    const name = service.buildFilename(meta({ doi: null, pmid: '12345678' }));
    expect(name).toMatch(/PMID12345678/);
  });

  it('falls back to itemKey when no DOI or PMID', () => {
    const name = service.buildFilename(meta({ doi: null, pmid: null }));
    expect(name).toMatch(/ABC123/);
  });

  it('sanitizes slashes in DOI', () => {
    const name = service.buildFilename(meta({ doi: '10.1038/test/path' }));
    expect(name).not.toMatch(/\//);
  });

  it('keeps total length reasonable', () => {
    const longTitle = 'A'.repeat(300);
    const name = service.buildFilename(meta({ title: longTitle }));
    expect(name.length).toBeLessThan(250);
  });

  it('handles title with special characters', () => {
    const name = service.buildFilename(meta({ title: 'Effects of <Drug> on "Memory": A Study' }));
    expect(name).not.toMatch(/[<>"]/);
  });

  it('filters stop words from title', () => {
    const name = service.buildFilename(meta({ title: 'The Effect of a Drug on the Brain' }));
    // "The", "of", "a", "on" are stop words
    expect(name).toContain('Effect');
    expect(name).toContain('Drug');
    expect(name).toContain('Brain');
  });
});
