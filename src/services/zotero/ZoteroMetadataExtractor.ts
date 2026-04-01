/**
 * Extracts item metadata via the Zotero Web API.
 * Falls back to DOM scraping if no API key is configured.
 */
import { ItemMetadata, ZoteroAttachment } from '../../types';
import { ZoteroApiClient, toItemMetadata, toAttachment } from './ZoteroApiClient';
import { ZoteroPageInfo } from './ZoteroPageDetector';
import { createLogger } from '../../utils/Logger';

const logger = createLogger('MetadataExtractor');

export class ZoteroMetadataExtractor {
  constructor(private client: ZoteroApiClient) {}

  async extractItem(pageInfo: ZoteroPageInfo): Promise<ItemMetadata> {
    if (!pageInfo.itemKey) {
      throw new Error('extractItem called without itemKey');
    }
    logger.info(`Extracting metadata for item ${pageInfo.itemKey}`);
    const apiItem = await this.client.getItem(
      pageInfo.libraryType,
      pageInfo.libraryId,
      pageInfo.itemKey,
    );
    return toItemMetadata(apiItem, pageInfo.libraryType, pageInfo.libraryId);
  }

  async extractAttachments(pageInfo: ZoteroPageInfo, itemKey: string): Promise<ZoteroAttachment[]> {
    logger.info(`Fetching children for item ${itemKey}`);
    const children = await this.client.getItemChildren(
      pageInfo.libraryType,
      pageInfo.libraryId,
      itemKey,
    );
    return children
      .filter((child) => child.data.itemType === 'attachment')
      .map(toAttachment);
  }

  async extractCollectionItems(pageInfo: ZoteroPageInfo): Promise<ItemMetadata[]> {
    if (!pageInfo.collectionKey) {
      throw new Error('extractCollectionItems called without collectionKey');
    }
    logger.info(`Fetching items for collection ${pageInfo.collectionKey}`);

    // Paginate if needed (Zotero API max 100 per request)
    const allItems: ItemMetadata[] = [];
    let start = 0;
    const limit = 100;

    while (true) {
      const batch = await this.client.getCollectionItems(
        pageInfo.libraryType,
        pageInfo.libraryId,
        pageInfo.collectionKey,
        limit,
        start,
      );
      for (const item of batch) {
        // Skip attachment items at the top level
        if (item.data.itemType !== 'attachment') {
          allItems.push(toItemMetadata(item, pageInfo.libraryType, pageInfo.libraryId));
        }
      }
      if (batch.length < limit) break;
      start += limit;
    }

    logger.info(`Found ${allItems.length} items in collection`);
    return allItems;
  }
}
