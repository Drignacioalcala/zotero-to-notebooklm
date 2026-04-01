/**
 * Finds the best PDF attachment for a Zotero item and returns the download URL.
 * Priority: imported PDF > linked PDF (linked files can't be downloaded via API).
 */
import { ZoteroAttachment } from '../../types';
import { ZoteroApiClient } from './ZoteroApiClient';
import { createLogger } from '../../utils/Logger';

const logger = createLogger('AttachmentResolver');

export class ZoteroAttachmentResolver {
  constructor(private client: ZoteroApiClient) {}

  /**
   * Returns the best downloadable PDF attachment for a given item key,
   * along with the download URL. Returns null if none found.
   */
  findBestPdfAttachment(
    attachments: ZoteroAttachment[],
  ): ZoteroAttachment | null {
    // First, look for imported PDFs (stored in Zotero storage)
    const importedPdf = attachments.find(
      (a) => a.contentType === 'application/pdf',
    );
    if (importedPdf) {
      logger.info(`Found PDF attachment: ${importedPdf.title} (${importedPdf.itemKey})`);
      return importedPdf;
    }

    logger.info('No PDF attachment found');
    return null;
  }

  getDownloadUrl(
    attachment: ZoteroAttachment,
    libraryType: 'user' | 'group',
    libraryId: string,
  ): string {
    return this.client.getAttachmentFileUrl(libraryType, libraryId, attachment.itemKey);
  }
}
