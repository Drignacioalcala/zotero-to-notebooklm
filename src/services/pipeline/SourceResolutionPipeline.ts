/**
 * SourceResolutionPipeline
 *
 * Determines the best source to send to NotebookLM for a given Zotero item.
 * Priority (high → low):
 *  1. Zotero PDF attachment (stored in Zotero)
 *  2. OA PDF (via Unpaywall)
 *  3. OA landing page URL
 *  4. PubMed abstract page (if PMID exists)
 *  5. DOI landing page
 *  6. Item URL
 *
 * Returns a ResolvedSource describing what to send and how.
 */
import { ItemMetadata, ResolvedSource, ZoteroAttachment } from '../../types';
import { ZoteroAttachmentResolver } from '../zotero/ZoteroAttachmentResolver';
import { OpenAccessResolver } from '../oa/OpenAccessResolver';
import { FileNamingService } from '../naming/FileNamingService';
import { createLogger } from '../../utils/Logger';
import { withTimeout } from '../../utils/timeout';

const logger = createLogger('Pipeline');
const PDF_FETCH_TIMEOUT = 30000;

export interface PipelineContext {
  attachments: ZoteroAttachment[];
  attachmentResolver: ZoteroAttachmentResolver;
  oaResolver: OpenAccessResolver;
  namingService: FileNamingService;
  /** Function to fetch a PDF by URL; injected so it can be mocked in tests */
  fetchPdf: (url: string) => Promise<Blob>;
}

export async function resolveSource(
  meta: ItemMetadata,
  ctx: PipelineContext,
): Promise<ResolvedSource> {
  const filename = ctx.namingService.buildFilename(meta);

  // Step 1: Zotero PDF attachment
  const pdfAttachment = ctx.attachmentResolver.findBestPdfAttachment(ctx.attachments);
  if (pdfAttachment) {
    logger.info(`[${meta.itemKey}] Step 1: Found Zotero PDF attachment`);
    const downloadUrl = ctx.attachmentResolver.getDownloadUrl(
      pdfAttachment,
      meta.libraryType,
      meta.libraryId,
    );
    try {
      const blob = await withTimeout(ctx.fetchPdf(downloadUrl), PDF_FETCH_TIMEOUT, 'Zotero PDF');
      return {
        type: 'pdf-zotero',
        pdfBlob: blob,
        filename,
        url: null,
        description: `Zotero PDF: ${pdfAttachment.title}`,
      };
    } catch (err) {
      logger.warn(`[${meta.itemKey}] Zotero PDF download failed, continuing pipeline`, err);
    }
  }

  // Step 2 & 3: Open Access
  if (meta.doi) {
    logger.info(`[${meta.itemKey}] Step 2/3: Trying OA resolution for DOI ${meta.doi}`);
    const oaResult = await ctx.oaResolver.resolve(meta.doi);

    if (oaResult.isOA && oaResult.hasPdf && oaResult.pdfUrl) {
      try {
        const blob = await withTimeout(
          ctx.fetchPdf(oaResult.pdfUrl),
          PDF_FETCH_TIMEOUT,
          'OA PDF',
        );
        logger.info(`[${meta.itemKey}] OA PDF fetched successfully`);
        return {
          type: 'pdf-oa',
          pdfBlob: blob,
          filename,
          url: null,
          description: `OA PDF via Unpaywall: ${oaResult.pdfUrl}`,
        };
      } catch (err) {
        logger.warn(`[${meta.itemKey}] OA PDF fetch failed, trying landing page`, err);
      }
    }

    if (oaResult.isOA && oaResult.landingPageUrl) {
      logger.info(`[${meta.itemKey}] Using OA landing page`);
      return {
        type: 'url-oa',
        pdfBlob: null,
        filename: null,
        url: oaResult.landingPageUrl,
        description: `OA landing page: ${oaResult.landingPageUrl}`,
      };
    }
  }

  // Step 4: PubMed abstract
  if (meta.pmid) {
    const pubmedUrl = `https://pubmed.ncbi.nlm.nih.gov/${meta.pmid}/`;
    logger.info(`[${meta.itemKey}] Step 4: Using PubMed abstract`);
    return {
      type: 'url-pubmed',
      pdfBlob: null,
      filename: null,
      url: pubmedUrl,
      description: `PubMed abstract: ${pubmedUrl}`,
    };
  }

  // Step 5: DOI landing page
  if (meta.doi) {
    const doiUrl = `https://doi.org/${meta.doi}`;
    logger.info(`[${meta.itemKey}] Step 5: Using DOI landing page`);
    return {
      type: 'url-doi',
      pdfBlob: null,
      filename: null,
      url: doiUrl,
      description: `DOI landing page: ${doiUrl}`,
    };
  }

  // Step 6: Item URL
  if (meta.url) {
    logger.info(`[${meta.itemKey}] Step 6: Using item URL`);
    return {
      type: 'url-item',
      pdfBlob: null,
      filename: null,
      url: meta.url,
      description: `Item URL: ${meta.url}`,
    };
  }

  throw new Error(
    `No source could be resolved for item ${meta.itemKey} ("${meta.title}"). ` +
      `Item has no PDF attachment, no DOI, no PMID, and no URL.`,
  );
}
