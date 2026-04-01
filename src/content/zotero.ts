/**
 * Content script for zotero.org
 * - Detects the page type (item or collection)
 * - Injects "Send to NotebookLM" button(s)
 * - Handles SPA navigation (Zotero Web is a React app)
 */
import { detectZoteroPage, ZoteroPageInfo } from '../services/zotero/ZoteroPageDetector';
import { createLogger } from '../utils/Logger';
import { getSettings } from '../utils/storage';

const logger = createLogger('ZoteroContent');
const BUTTON_ID_ITEM = 'z2nlm-send-item-btn';
const BUTTON_ID_COLLECTION = 'z2nlm-send-collection-btn';
const INJECTED_ATTR = 'data-z2nlm-injected';

// ─── Main entry point ─────────────────────────────────────────────────────────

init();

function init() {
  logger.info('Zotero content script loaded');
  injectButtons();

  // Zotero Web is a SPA — observe URL changes
  let lastUrl = location.href;
  const observer = new MutationObserver(() => {
    if (location.href !== lastUrl) {
      lastUrl = location.href;
      logger.debug(`URL changed to ${lastUrl}`);
      // Small delay to let React render the new view
      setTimeout(injectButtons, 800);
    }
  });
  observer.observe(document.body, { childList: true, subtree: true });
}

function injectButtons() {
  const pageInfo = detectZoteroPage();
  logger.debug(`Page type: ${pageInfo.pageType}`);

  if (pageInfo.pageType === 'item') {
    injectItemButton(pageInfo);
  } else if (pageInfo.pageType === 'collection') {
    injectCollectionButton(pageInfo);
  }
}

// ─── Item page button ─────────────────────────────────────────────────────────

function injectItemButton(pageInfo: ZoteroPageInfo) {
  if (document.getElementById(BUTTON_ID_ITEM)) return; // already injected

  // Wait for item detail panel to be rendered
  waitForElement(
    [
      '.item-details',
      '.item-pane',
      '.item-metadata',
      '[class*="ItemPane"]',
      '[class*="itemPane"]',
      '.library-content',
      '#item-pane',
    ],
    (container) => {
      if (container.getAttribute(INJECTED_ATTR) === 'true') return;
      container.setAttribute(INJECTED_ATTR, 'true');

      const btn = createButton('Send to NotebookLM', BUTTON_ID_ITEM, 'z2nlm-btn-item');
      btn.addEventListener('click', () => handleSendItem(pageInfo));

      // Try to insert after the item title or at the top of the pane
      const title = container.querySelector('h2, h3, .item-title, [class*="title"]');
      if (title?.parentNode) {
        title.parentNode.insertBefore(btn, title.nextSibling);
      } else {
        container.prepend(btn);
      }
      logger.info('Item button injected');
    },
  );
}

// ─── Collection page button ───────────────────────────────────────────────────

function injectCollectionButton(pageInfo: ZoteroPageInfo) {
  if (document.getElementById(BUTTON_ID_COLLECTION)) return;

  waitForElement(
    [
      '.collection-header',
      '.items-toolbar',
      '.library-toolbar',
      '[class*="CollectionHeader"]',
      '[class*="toolbar"]',
      '.collection-details',
    ],
    (container) => {
      if (container.getAttribute(INJECTED_ATTR) === 'true') return;
      container.setAttribute(INJECTED_ATTR, 'true');

      const btn = createButton('Send collection to NotebookLM', BUTTON_ID_COLLECTION, 'z2nlm-btn-collection');
      btn.addEventListener('click', () => handleSendCollection(pageInfo));
      container.appendChild(btn);
      logger.info('Collection button injected');
    },
  );
}

// ─── Handlers ────────────────────────────────────────────────────────────────

async function handleSendItem(pageInfo: ZoteroPageInfo) {
  const settings = await getSettings();
  if (!settings.zoteroApiKey) {
    showToast('error', 'Zotero API key not configured. Open extension options.');
    return;
  }

  const notebookId = await promptNotebookSelection();
  if (!notebookId) return;

  const btn = document.getElementById(BUTTON_ID_ITEM) as HTMLButtonElement;
  setButtonState(btn, 'loading', 'Sending…');

  try {
    const result = await chrome.runtime.sendMessage({
      type: 'SEND_ITEM',
      payload: { pageInfo, notebookId },
    });

    if (result?.success) {
      setButtonState(btn, 'success', 'Sent!');
      showToast('success', `Sent to NotebookLM as ${result.sourceType}`);
    } else {
      setButtonState(btn, 'error', 'Failed');
      showToast('error', result?.error ?? 'Unknown error');
    }
  } catch (err) {
    setButtonState(btn, 'error', 'Failed');
    showToast('error', String(err));
  } finally {
    setTimeout(() => setButtonState(btn, 'default', 'Send to NotebookLM'), 4000);
  }
}

async function handleSendCollection(pageInfo: ZoteroPageInfo) {
  const settings = await getSettings();
  if (!settings.zoteroApiKey) {
    showToast('error', 'Zotero API key not configured. Open extension options.');
    return;
  }

  const notebookId = await promptNotebookSelection();
  if (!notebookId) return;

  const btn = document.getElementById(BUTTON_ID_COLLECTION) as HTMLButtonElement;
  setButtonState(btn, 'loading', 'Sending collection…');

  try {
    const result = await chrome.runtime.sendMessage({
      type: 'SEND_COLLECTION',
      payload: {
        pageInfo,
        notebookId,
        limitItems: settings.batchLimit,
      },
    });

    const p = result as { succeeded: number; failed: number; total: number };
    setButtonState(btn, 'success', `Done (${p.succeeded}/${p.total})`);
    showToast(
      p.failed > 0 ? 'warn' : 'success',
      `Collection sent: ${p.succeeded} OK, ${p.failed} failed`,
    );
  } catch (err) {
    setButtonState(btn, 'error', 'Failed');
    showToast('error', String(err));
  } finally {
    setTimeout(() => setButtonState(btn, 'default', 'Send collection to NotebookLM'), 6000);
  }
}

// ─── Notebook selection (simple inline prompt using the popup) ────────────────

async function promptNotebookSelection(): Promise<string | null> {
  // We open the popup programmatically — but MV3 doesn't allow that from content scripts.
  // Instead, we send a message to background which returns the default/saved notebook,
  // or we use a simple inline dialog.
  return new Promise((resolve) => {
    const overlay = buildNotebookSelector(resolve);
    document.body.appendChild(overlay);
  });
}

function buildNotebookSelector(resolve: (id: string | null) => void): HTMLElement {
  const overlay = document.createElement('div');
  overlay.className = 'z2nlm-overlay';
  overlay.id = 'z2nlm-notebook-selector';
  overlay.innerHTML = `
    <div class="z2nlm-dialog">
      <h3 class="z2nlm-dialog-title">Send to NotebookLM</h3>
      <p class="z2nlm-dialog-subtitle">Choose a destination notebook</p>
      <div class="z2nlm-notebook-list" id="z2nlm-nb-list">
        <div class="z2nlm-loading">Loading notebooks…</div>
      </div>
      <div class="z2nlm-dialog-footer">
        <button class="z2nlm-btn z2nlm-btn-secondary" id="z2nlm-cancel">Cancel</button>
        <button class="z2nlm-btn z2nlm-btn-primary" id="z2nlm-new-nb">+ New notebook</button>
      </div>
    </div>
  `;

  const close = () => { overlay.remove(); resolve(null); };

  overlay.querySelector('#z2nlm-cancel')?.addEventListener('click', close);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });

  overlay.querySelector('#z2nlm-new-nb')?.addEventListener('click', async () => {
    const title = prompt('New notebook name:');
    if (!title) return;
    overlay.remove();
    const nb = await chrome.runtime.sendMessage({ type: 'CREATE_NOTEBOOK', payload: { title } });
    resolve(nb?.id ?? null);
  });

  // Load notebooks asynchronously
  chrome.runtime.sendMessage({ type: 'GET_NOTEBOOKS' }).then((res) => {
    const list = overlay.querySelector('#z2nlm-nb-list');
    if (!list) return;
    const notebooks = res?.notebooks ?? [];

    if (!notebooks.length) {
      list.innerHTML = '<p class="z2nlm-empty">No notebooks found. Make sure you\'re logged in to NotebookLM.</p>';
      return;
    }

    list.innerHTML = '';
    for (const nb of notebooks) {
      const item = document.createElement('button');
      item.className = 'z2nlm-nb-item';
      item.textContent = nb.title;
      item.addEventListener('click', () => { overlay.remove(); resolve(nb.id); });
      list.appendChild(item);
    }
  }).catch(() => {
    const list = overlay.querySelector('#z2nlm-nb-list');
    if (list) list.innerHTML = '<p class="z2nlm-empty z2nlm-error">Could not load notebooks.</p>';
  });

  return overlay;
}

// ─── UI helpers ───────────────────────────────────────────────────────────────

function createButton(text: string, id: string, className: string): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.id = id;
  btn.className = `z2nlm-btn z2nlm-btn-primary ${className}`;
  btn.textContent = text;
  btn.setAttribute('aria-label', text);
  return btn;
}

type ButtonState = 'default' | 'loading' | 'success' | 'error';
function setButtonState(btn: HTMLButtonElement | null, state: ButtonState, text: string) {
  if (!btn) return;
  btn.textContent = text;
  btn.disabled = state === 'loading';
  btn.className = btn.className.replace(/z2nlm-state-\w+/g, '');
  btn.classList.add(`z2nlm-state-${state}`);
}

type ToastType = 'success' | 'error' | 'warn';
function showToast(type: ToastType, message: string) {
  const toast = document.createElement('div');
  toast.className = `z2nlm-toast z2nlm-toast-${type}`;
  toast.textContent = message;
  document.body.appendChild(toast);
  setTimeout(() => {
    toast.classList.add('z2nlm-toast-fade');
    setTimeout(() => toast.remove(), 500);
  }, 4000);
}

// ─── DOM utilities ────────────────────────────────────────────────────────────

function waitForElement(selectors: string[], callback: (el: Element) => void, timeout = 8000) {
  for (const sel of selectors) {
    const el = document.querySelector(sel);
    if (el) { callback(el); return; }
  }

  const observer = new MutationObserver(() => {
    for (const sel of selectors) {
      const el = document.querySelector(sel);
      if (el) {
        observer.disconnect();
        callback(el);
        return;
      }
    }
  });
  observer.observe(document.body, { childList: true, subtree: true });
  setTimeout(() => observer.disconnect(), timeout);
}
