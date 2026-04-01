/**
 * Content script for notebooklm.google.com
 *
 * Receives messages from the background service worker and executes
 * DOM automation on the NotebookLM page.
 *
 * All DOM interaction is delegated to NotebookLMWebAdapter functions
 * to keep this file thin.
 */
import {
  listNotebooks,
  createNotebook,
  addUrlSource,
  addPdfSource,
} from '../services/notebooklm/NotebookLMWebAdapter';
import { createLogger } from '../utils/Logger';

const logger = createLogger('NLMContent');

logger.info('NotebookLM content script loaded');

chrome.runtime.onMessage.addListener(
  (message: { type: string; payload?: unknown }, _sender, sendResponse) => {
    handleMessage(message).then(sendResponse).catch((err) => {
      logger.error('Content script error', err);
      sendResponse({ error: String(err) });
    });
    return true; // async response
  },
);

async function handleMessage(message: { type: string; payload?: unknown }): Promise<unknown> {
  logger.debug(`Received message: ${message.type}`);

  switch (message.type) {
    case 'GET_NOTEBOOKS': {
      try {
        const notebooks = await listNotebooks();
        return { notebooks };
      } catch (err) {
        return { notebooks: [], error: String(err) };
      }
    }

    case 'CREATE_NOTEBOOK': {
      const { title } = message.payload as { title: string };
      return createNotebook(title);
    }

    case 'ADD_URL_SOURCE': {
      const { notebookId, url } = message.payload as { notebookId: string; url: string };
      return addUrlSource(notebookId, url);
    }

    case 'ADD_PDF_SOURCE': {
      const { notebookId, base64, filename, mimeType } = message.payload as {
        notebookId: string;
        base64: string;
        filename: string;
        mimeType: string;
      };
      return addPdfSource(notebookId, base64, filename, mimeType);
    }

    default:
      logger.warn(`Unknown message type: ${message.type}`);
      return { error: `Unknown message: ${message.type}` };
  }
}
