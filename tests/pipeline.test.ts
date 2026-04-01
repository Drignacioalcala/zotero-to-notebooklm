import { resolveSource, PipelineContext } from '../src/services/pipeline/SourceResolutionPipeline';
import { ItemMetadata, ZoteroAttachment, OAResult } from '../src/types';
import { ZoteroAttachmentResolver } from '../src/services/zotero/ZoteroAttachmentResolver';
import { OpenAccessResolver } from '../src/services/oa/OpenAccessResolver';
import { FileNamingService } from '../src/services/naming/FileNamingService';

// ─── Mocks ────────────────────────────────────────────────────────────────────

function makeMeta(overrides: Partial<ItemMetadata> = {}): ItemMetadata {
  return {
    itemKey: 'KEY1',
    itemType: 'journalArticle',
    title: 'Test Article',
    authors: ['Doe, John'],
    year: '2023',
    journal: null,
    doi: '10.1234/test',
    pmid: null,
    url: null,
    abstractNote: null,
    libraryType: 'user',
    libraryId: '123',
    ...overrides,
  };
}

function makePdfBlob(): Blob {
  return new Blob(['%PDF-1.4 content'], { type: 'application/pdf' });
}

function makeAttachment(overrides: Partial<ZoteroAttachment> = {}): ZoteroAttachment {
  return {
    itemKey: 'ATT1',
    title: 'Full Text PDF',
    contentType: 'application/pdf',
    url: null,
    parentKey: 'KEY1',
    ...overrides,
  };
}

function makeResolver(attachment: ZoteroAttachment | null): ZoteroAttachmentResolver {
  return {
    findBestPdfAttachment: () => attachment,
    getDownloadUrl: () => 'https://api.zotero.org/users/123/items/ATT1/file',
  } as unknown as ZoteroAttachmentResolver;
}

function makeOAResolver(result: OAResult): OpenAccessResolver {
  return {
    resolve: async () => result,
  } as unknown as OpenAccessResolver;
}

function makeContext(overrides: Partial<PipelineContext> = {}): PipelineContext {
  return {
    attachments: [],
    attachmentResolver: makeResolver(null),
    oaResolver: makeOAResolver({ isOA: false, hasPdf: false, pdfUrl: null, landingPageUrl: null }),
    namingService: new FileNamingService(),
    fetchPdf: async () => makePdfBlob(),
    ...overrides,
  };
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('SourceResolutionPipeline', () => {
  it('returns pdf-zotero when PDF attachment exists', async () => {
    const attachment = makeAttachment();
    const ctx = makeContext({
      attachments: [attachment],
      attachmentResolver: makeResolver(attachment),
    });
    const result = await resolveSource(makeMeta(), ctx);
    expect(result.type).toBe('pdf-zotero');
    expect(result.pdfBlob).not.toBeNull();
    expect(result.filename).toMatch(/\.pdf$/);
  });

  it('falls back to OA PDF when Zotero attachment download fails', async () => {
    const attachment = makeAttachment();
    const ctx = makeContext({
      attachments: [attachment],
      attachmentResolver: makeResolver(attachment),
      oaResolver: makeOAResolver({
        isOA: true,
        hasPdf: true,
        pdfUrl: 'https://example.com/article.pdf',
        landingPageUrl: null,
      }),
      fetchPdf: async (url: string) => {
        if (url.includes('zotero.org')) throw new Error('Download failed');
        return makePdfBlob();
      },
    });
    const result = await resolveSource(makeMeta(), ctx);
    expect(result.type).toBe('pdf-oa');
  });

  it('uses OA landing page when PDF fetch fails', async () => {
    const ctx = makeContext({
      oaResolver: makeOAResolver({
        isOA: true,
        hasPdf: true,
        pdfUrl: 'https://example.com/article.pdf',
        landingPageUrl: 'https://example.com/article',
      }),
      fetchPdf: async () => { throw new Error('PDF unavailable'); },
    });
    const result = await resolveSource(makeMeta(), ctx);
    expect(result.type).toBe('url-oa');
    expect(result.url).toBe('https://example.com/article');
  });

  it('uses OA landing page when no PDF in OA result', async () => {
    const ctx = makeContext({
      oaResolver: makeOAResolver({
        isOA: true,
        hasPdf: false,
        pdfUrl: null,
        landingPageUrl: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC123/',
      }),
    });
    const result = await resolveSource(makeMeta(), ctx);
    expect(result.type).toBe('url-oa');
  });

  it('falls back to PubMed URL when PMID exists', async () => {
    const ctx = makeContext();
    const result = await resolveSource(makeMeta({ doi: null, pmid: '12345678' }), ctx);
    expect(result.type).toBe('url-pubmed');
    expect(result.url).toMatch(/pubmed\.ncbi\.nlm\.nih\.gov\/12345678/);
  });

  it('falls back to DOI URL when no PMID', async () => {
    const ctx = makeContext();
    const result = await resolveSource(makeMeta({ pmid: null }), ctx);
    expect(result.type).toBe('url-doi');
    expect(result.url).toMatch(/doi\.org\/10\.1234\/test/);
  });

  it('falls back to item URL as last resort', async () => {
    const ctx = makeContext();
    const result = await resolveSource(
      makeMeta({ doi: null, pmid: null, url: 'https://example.com/paper' }),
      ctx,
    );
    expect(result.type).toBe('url-item');
    expect(result.url).toBe('https://example.com/paper');
  });

  it('throws when no source can be resolved', async () => {
    const ctx = makeContext();
    await expect(
      resolveSource(makeMeta({ doi: null, pmid: null, url: null }), ctx),
    ).rejects.toThrow();
  });
});
