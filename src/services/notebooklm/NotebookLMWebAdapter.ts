/**
 * NotebookLMWebAdapter
 *
 * ⚠️  FRAGILE LAYER ⚠️
 * Automates notebooklm.google.com using DOM manipulation via chrome.scripting.
 * This runs as an injected script in a NotebookLM tab, coordinated by messages
 * from the background service worker.
 *
 * Architecture:
 *  - Background opens/reuses a NotebookLM tab
 *  - Sends messages to the NotebookLM content script (content/notebooklm.ts)
 *  - Content script calls the functions exported from this module
 *
 * If NotebookLM's UI changes, update NotebookLMSelectors.ts and the logic here.
 */
import { NotebookInfo, AddSourceResult } from '../../types';
import { NLMSEL, queryFirst, queryAll } from './NotebookLMSelectors';
import { createLogger } from '../../utils/Logger';
import { waitUntil, sleep } from '../../utils/timeout';

const logger = createLogger('NLMAdapter');
const NOTEBOOKLM_BASE = 'https://notebooklm.google.com';
const ACTION_DELAY = 1500; // ms between UI interactions

// ─── Public API (called by content/notebooklm.ts) ────────────────────────────

export async function listNotebooks(): Promise<NotebookInfo[]> {
  logger.info('Listing notebooks');
  await ensureOnHomePage();
  await waitForNotebookList();

  const cards = queryAll(NLMSEL.notebookCard);
  logger.info(`Found ${cards.length} notebook cards`);

  return cards.map((card, idx) => {
    const titleEl = queryFirst(NLMSEL.notebookCardTitle, card);
    const title = titleEl?.textContent?.trim() ?? `Notebook ${idx + 1}`;
    // Extract notebook ID from link href if possible
    const linkEl = card.tagName === 'A' ? card : card.querySelector('a');
    const href = linkEl?.getAttribute('href') ?? '';
    const idMatch = href.match(/notebook\/([^/?#]+)/);
    const id = idMatch ? idMatch[1] : `notebook-${idx}`;
    return { id, title, sourceCount: 0 };
  });
}

export async function createNotebook(title: string): Promise<NotebookInfo> {
  logger.info(`Creating notebook: "${title}"`);
  await ensureOnHomePage();

  const createBtn = queryFirst(NLMSEL.createNotebookButton);
  if (!createBtn) throw new Error('Create notebook button not found');

  (createBtn as HTMLElement).click();
  await sleep(ACTION_DELAY);

  // Fill in the title
  const titleInput = queryFirst(NLMSEL.newNotebookTitleInput);
  if (titleInput) {
    (titleInput as HTMLInputElement).focus();
    (titleInput as HTMLInputElement).value = title;
    titleInput.dispatchEvent(new Event('input', { bubbles: true }));
    titleInput.dispatchEvent(new Event('change', { bubbles: true }));
    await sleep(300);
  }

  const confirmBtn = queryFirst(NLMSEL.newNotebookConfirm);
  if (!confirmBtn) throw new Error('Create notebook confirm button not found');

  (confirmBtn as HTMLElement).click();
  await sleep(ACTION_DELAY * 2);

  // After creation, we should be on the new notebook page
  const idMatch = window.location.href.match(/notebook\/([^/?#]+)/);
  const id = idMatch ? idMatch[1] : 'new-notebook';

  return { id, title, sourceCount: 0 };
}

export async function addUrlSource(notebookId: string, url: string): Promise<AddSourceResult> {
  logger.info(`Adding URL source to notebook ${notebookId}: ${url}`);
  try {
    await navigateToNotebook(notebookId);
    await openAddSourceDialog();
    await selectUrlSourceType();
    await fillUrlInput(url);
    await confirmAddSource();
    logger.info(`URL source added successfully`);
    return { success: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    logger.error(`Failed to add URL source: ${msg}`);
    return { success: false, error: msg };
  }
}

export async function addPdfSource(
  notebookId: string,
  base64: string,
  filename: string,
  mimeType: string,
): Promise<AddSourceResult> {
  logger.info(`Adding PDF source to notebook ${notebookId}: ${filename}`);
  try {
    await navigateToNotebook(notebookId);
    await openAddSourceDialog();
    await uploadPdfFile(base64, filename, mimeType);
    await confirmAddSource();
    logger.info(`PDF source added successfully`);
    return { success: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    logger.error(`Failed to add PDF source: ${msg}`);
    return { success: false, error: msg };
  }
}

// ─── Internal helpers ─────────────────────────────────────────────────────────

async function ensureOnHomePage(): Promise<void> {
  if (!window.location.href.startsWith(NOTEBOOKLM_BASE)) {
    window.location.href = NOTEBOOKLM_BASE;
    await sleep(3000);
  }
  // If on a notebook page, navigate home
  if (window.location.href.includes('/notebook/')) {
    window.location.href = NOTEBOOKLM_BASE;
    await sleep(3000);
  }
}

async function waitForNotebookList(): Promise<void> {
  await waitUntil(() => queryAll(NLMSEL.notebookCard).length > 0, {
    timeout: 15000,
    interval: 500,
  });
}

async function navigateToNotebook(notebookId: string): Promise<void> {
  const targetUrl = `${NOTEBOOKLM_BASE}/notebook/${notebookId}`;
  if (!window.location.href.includes(notebookId)) {
    window.location.href = targetUrl;
    // Wait for the notebook page to load with some indicator
    await waitUntil(() => queryFirst(NLMSEL.addSourceButton) !== null, {
      timeout: 20000,
      interval: 500,
    });
    await sleep(ACTION_DELAY);
  }
}

async function openAddSourceDialog(): Promise<void> {
  const addBtn = queryFirst(NLMSEL.addSourceButton);
  if (!addBtn) throw new Error('Add source button not found. Is the notebook open?');

  (addBtn as HTMLElement).click();
  await sleep(ACTION_DELAY);

  // Wait for dialog to appear
  await waitUntil(() => queryFirst(NLMSEL.addSourceDialog) !== null, {
    timeout: 8000,
    interval: 300,
  });
  await sleep(300);
}

async function selectUrlSourceType(): Promise<void> {
  const urlTab = queryFirst(NLMSEL.sourceTypeUrlTab);
  if (urlTab) {
    (urlTab as HTMLElement).click();
    await sleep(500);
  }
  // If no tab found, assume URL input is already visible (single-mode dialog)
}

async function fillUrlInput(url: string): Promise<void> {
  const input = queryFirst(NLMSEL.sourceUrlInput);
  if (!input) throw new Error('URL input field not found in add-source dialog');

  const inputEl = input as HTMLInputElement;
  inputEl.focus();
  inputEl.value = url;
  inputEl.dispatchEvent(new Event('input', { bubbles: true }));
  inputEl.dispatchEvent(new Event('change', { bubbles: true }));
  await sleep(300);
}

async function uploadPdfFile(base64: string, filename: string, mimeType: string): Promise<void> {
  const fileInput = queryFirst(NLMSEL.sourceFileInput);
  if (!fileInput) throw new Error('File input not found in add-source dialog');

  // Convert base64 back to blob and create a File object
  const binaryStr = atob(base64);
  const bytes = new Uint8Array(binaryStr.length);
  for (let i = 0; i < binaryStr.length; i++) {
    bytes[i] = binaryStr.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: mimeType });
  const file = new File([blob], filename, { type: mimeType });

  // Inject the file into the input via DataTransfer
  const dt = new DataTransfer();
  dt.items.add(file);
  (fileInput as HTMLInputElement).files = dt.files;
  fileInput.dispatchEvent(new Event('change', { bubbles: true }));
  await sleep(500);
}

async function confirmAddSource(): Promise<void> {
  const confirmBtn = queryFirst(NLMSEL.sourceConfirmButton);
  if (!confirmBtn) throw new Error('Confirm/Insert button not found');

  (confirmBtn as HTMLElement).click();

  // Wait for the loading spinner to appear and then disappear
  await sleep(1000);
  try {
    await waitUntil(() => queryFirst(NLMSEL.sourceLoadingIndicator) !== null, {
      timeout: 3000,
      interval: 200,
    });
    await waitUntil(() => queryFirst(NLMSEL.sourceLoadingIndicator) === null, {
      timeout: 30000,
      interval: 500,
    });
  } catch {
    // Loading indicator may not appear for fast operations — not an error
  }

  await sleep(ACTION_DELAY);
}
