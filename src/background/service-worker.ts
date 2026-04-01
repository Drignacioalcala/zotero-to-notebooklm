/**
 * Background Service Worker (MV3)
 *
 * Responsibilities:
 *  - Receives messages from content scripts and popup
 *  - Coordinates the full send-to-NotebookLM flow
 *  - Handles cross-origin fetches (PDF downloads, Unpaywall)
 *  - Manages the NotebookLM tab lifecycle
 */
import { ExtensionMessage, FetchPdfResponse, GetNotebooksResponse } from '../types';
import { getSettings } from '../utils/storage';
import { createLogger } from '../utils/Logger';
import { ZoteroApiClient } from '../services/zotero/ZoteroApiClient';
import { ZoteroMetadataExtractor } from '../services/zotero/ZoteroMetadataExtractor';
import { ZoteroAttachmentResolver } from '../services/zotero/ZoteroAttachmentResolver';
import { OpenAccessResolver } from '../services/oa/OpenAccessResolver';
import { FileNamingService } from '../services/naming/FileNamingService';
import { resolveSource } from '../services/pipeline/SourceResolutionPipeline';
import { runBatchImport, splitIntoBatches, NOTEBOOKLM_SOURCE_LIMIT } from '../services/batch/BatchImportService';
import { NotebookProvider } from '../services/notebooklm/NotebookProvider';
import { NotebookInfo, AddSourceResult, BatchProgress, ItemMetadata } from '../types';

const logger = createLogger('Background');

// ─── NotebookLM tab management ───────────────────────────────────────────────

let notebooklmTabId: number | null = null;

async function getOrOpenNotebookLMTab(): Promise<number> {
  if (notebooklmTabId !== null) {
    try {
      const tab = await chrome.tabs.get(notebooklmTabId);
      if (tab && tab.id) return tab.id;
    } catch {
      notebooklmTabId = null;
    }
  }
  // Look for existing NotebookLM tab
  const tabs = await chrome.tabs.query({ url: 'https://notebooklm.google.com/*' });
  if (tabs.length > 0 && tabs[0].id) {
    notebooklmTabId = tabs[0].id;
    return tabs[0].id;
  }
  // Open a new one
  const newTab = await chrome.tabs.create({
    url: 'https://notebooklm.google.com',
    active: false,
  });
  notebooklmTabId = newTab.id ?? null;
  if (!notebooklmTabId) throw new Error('Failed to create NotebookLM tab');
  // Wait for it to load
  await waitForTabLoad(notebooklmTabId);
  return notebooklmTabId;
}

function waitForTabLoad(tabId: number): Promise<void> {
  return new Promise((resolve) => {
    function onUpdated(id: number, info: chrome.tabs.TabChangeInfo) {
      if (id === tabId && info.status === 'complete') {
        chrome.tabs.onUpdated.removeListener(onUpdated);
        resolve();
      }
    }
    chrome.tabs.onUpdated.addListener(onUpdated);
    setTimeout(resolve, 15000); // safety timeout
  });
}

// ─── NotebookLM provider (communicates with content script) ──────────────────

function makeNotebookLMProvider(tabId: number): NotebookProvider {
  async function sendToNLM<T>(type: string, payload?: unknown): Promise<T> {
    return chrome.tabs.sendMessage(tabId, { type, payload });
  }

  return {
    async listNotebooks(): Promise<NotebookInfo[]> {
      const res: GetNotebooksResponse = await sendToNLM('GET_NOTEBOOKS');
      if (res.error) throw new Error(res.error);
      return res.notebooks;
    },
    async createNotebook(title: string): Promise<NotebookInfo> {
      return sendToNLM('CREATE_NOTEBOOK', { title });
    },
    async addUrlSource(notebookId: string, url: string): Promise<AddSourceResult> {
      return sendToNLM('ADD_URL_SOURCE', { notebookId, url });
    },
    async addPdfSource(notebookId: string, blob: Blob, filename: string): Promise<AddSourceResult> {
      // Transfer blob as base64 (can't pass Blob across message boundary)
      const base64 = await blobToBase64(blob);
      return sendToNLM('ADD_PDF_SOURCE', {
        notebookId,
        base64,
        filename,
        mimeType: blob.type || 'application/pdf',
      });
    },
  };
}

// ─── PDF fetching ────────────────────────────────────────────────────────────

async function fetchPdfBlob(url: string): Promise<Blob> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`PDF fetch failed: ${res.status} ${url}`);
  const ct = res.headers.get('content-type') ?? '';
  if (!ct.includes('pdf') && !ct.includes('octet-stream')) {
    logger.warn(`Unexpected content-type "${ct}" for URL ${url}`);
  }
  return res.blob();
}

// ─── Message handler ─────────────────────────────────────────────────────────

chrome.runtime.onMessage.addListener(
  (message: ExtensionMessage, _sender, sendResponse) => {
    handleMessage(message).then(sendResponse).catch((err) => {
      logger.error('Message handler error', err);
      sendResponse({ error: String(err) });
    });
    return true; // Keep message channel open for async response
  },
);

async function handleMessage(message: ExtensionMessage): Promise<unknown> {
  const settings = await getSettings();
  const apiClient = new ZoteroApiClient(settings.zoteroApiKey);
  const extractor = new ZoteroMetadataExtractor(apiClient);
  const attResolver = new ZoteroAttachmentResolver(apiClient);
  const oaResolver = new OpenAccessResolver(settings.unpaywallEmail);
  const namingService = new FileNamingService();

  switch (message.type) {
    case 'GET_NOTEBOOKS': {
      const tabId = await getOrOpenNotebookLMTab();
      const provider = makeNotebookLMProvider(tabId);
      const notebooks = await provider.listNotebooks();
      return { notebooks };
    }

    case 'CREATE_NOTEBOOK': {
      const { title } = message.payload as { title: string };
      const tabId = await getOrOpenNotebookLMTab();
      const provider = makeNotebookLMProvider(tabId);
      return provider.createNotebook(title);
    }

    case 'SEND_ITEM': {
      const { pageInfo: rawPageInfo, notebookId } = message.payload as {
        pageInfo: { libraryType: 'user' | 'group'; libraryId: string; itemKey: string };
        notebookId: string;
      };
      const pageInfo = { pageType: 'item' as const, ...rawPageInfo };

      const meta = await extractor.extractItem(pageInfo);
      const attachments = await extractor.extractAttachments(pageInfo, meta.itemKey);

      const tabId = await getOrOpenNotebookLMTab();
      const provider = makeNotebookLMProvider(tabId);

      const pipelineCtx = {
        attachments,
        attachmentResolver: attResolver,
        oaResolver,
        namingService,
        fetchPdf: fetchPdfBlob,
      };

      const source = await resolveSource(meta, pipelineCtx);
      logger.info(`Resolved source: ${source.description}`);

      let result: AddSourceResult;
      if (source.pdfBlob && source.filename) {
        result = await provider.addPdfSource(notebookId, source.pdfBlob, source.filename);
      } else if (source.url) {
        result = await provider.addUrlSource(notebookId, source.url);
      } else {
        throw new Error('No source resolved');
      }

      return { success: result.success, sourceType: source.type, error: result.error };
    }

    case 'SEND_COLLECTION': {
      const { pageInfo: rawCollPageInfo, notebookId, limitItems } = message.payload as {
        pageInfo: { libraryType: 'user' | 'group'; libraryId: string; collectionKey: string };
        notebookId: string;
        limitItems: number;
      };
      const pageInfo = { pageType: 'collection' as const, ...rawCollPageInfo };

      const items: ItemMetadata[] = await extractor.extractCollectionItems(pageInfo);
      const toProcess = items.slice(0, Math.min(limitItems, NOTEBOOKLM_SOURCE_LIMIT));

      const tabId = await getOrOpenNotebookLMTab();
      const provider = makeNotebookLMProvider(tabId);

      const results: BatchProgress[] = [];

      // If collection exceeds limit, split and notify (for now process first batch only)
      const batches = splitIntoBatches(toProcess, NOTEBOOKLM_SOURCE_LIMIT);

      for (const batch of batches) {
        const pipelineCtx = {
          attachments: [], // Will be resolved per-item in the pipeline
          attachmentResolver: attResolver,
          oaResolver,
          namingService,
          fetchPdf: fetchPdfBlob,
        };

        // For batch processing, we need attachments per item
        const batchWithAttachments: ItemMetadata[] = batch;
        const pipelineCtxPerItem = {
          ...pipelineCtx,
          // Attachments fetched inline per item
          fetchPdfWithAttachments: async (meta: ItemMetadata) => {
            const attachments = await extractor.extractAttachments(
              { pageType: 'item', libraryType: meta.libraryType, libraryId: meta.libraryId },
              meta.itemKey,
            );
            return resolveSource(meta, { ...pipelineCtx, attachments });
          },
        };

        const progress = await runBatchImport({
          notebookId,
          items: batchWithAttachments,
          pipelineCtx: {
            attachments: [],
            attachmentResolver: attResolver,
            oaResolver,
            namingService,
            fetchPdf: fetchPdfBlob,
          },
          provider,
          delayBetweenItems: settings.notebooklmActionDelay,
          limit: NOTEBOOKLM_SOURCE_LIMIT,
          onProgress: (p) => {
            // Broadcast progress to any open popup
            chrome.runtime.sendMessage({ type: 'BATCH_PROGRESS', payload: p }).catch(() => {});
          },
        });
        results.push(progress);
      }

      return results[0] ?? { total: 0, processed: 0, succeeded: 0, failed: 0, done: true };
    }

    case 'FETCH_PDF': {
      const { url } = message.payload as { url: string };
      try {
        const blob = await fetchPdfBlob(url);
        const base64 = await blobToBase64(blob);
        return { base64, contentType: blob.type } as FetchPdfResponse;
      } catch (err) {
        return { base64: null, contentType: null, error: String(err) } as FetchPdfResponse;
      }
    }

    default:
      logger.warn(`Unknown message type: ${message.type}`);
      return { error: `Unknown message: ${message.type}` };
  }
}

// ─── Utilities ────────────────────────────────────────────────────────────────

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result as string;
      // Strip the data URL prefix (e.g. "data:application/pdf;base64,")
      resolve(result.split(',')[1]);
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

// Keep service worker alive by listening to install/activate
chrome.runtime.onInstalled.addListener(() => {
  logger.info('Zotero to NotebookLM extension installed');
});
