import { detectZoteroPage } from '../services/zotero/ZoteroPageDetector';
import { getSettings, saveSettings } from '../utils/storage';
import { NotebookInfo, BatchProgress } from '../types';

const el = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const notebookSelect = el<HTMLSelectElement>('notebook-select');
const refreshBtn = el<HTMLButtonElement>('refresh-btn');
const createNbBtn = el<HTMLButtonElement>('create-nb-btn');
const pageInfoEl = el('page-info');
const sendItemBtn = el<HTMLButtonElement>('send-item-btn');
const statusBanner = el('status-banner');
const progressSection = el('progress-section');
const progressBar = el('progress-bar');
const progressText = el('progress-text');
const progressLog = el('progress-log');
const optionsLink = el<HTMLAnchorElement>('options-link');

let activeTabId: number | null = null;
let currentPageInfo: ReturnType<typeof detectZoteroPage> | null = null;

// ─── Init ─────────────────────────────────────────────────────────────────────

async function init() {
  optionsLink.addEventListener('click', (e) => {
    e.preventDefault();
    chrome.runtime.openOptionsPage();
  });

  refreshBtn.addEventListener('click', loadNotebooks);
  createNbBtn.addEventListener('click', handleCreateNotebook);
  sendItemBtn.addEventListener('click', handleSendItem);

  // Restore saved notebook
  const settings = await getSettings();

  // Detect current tab
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  activeTabId = tab?.id ?? null;

  if (tab?.url?.includes('zotero.org')) {
    const info = detectZoteroPage(tab.url);
    currentPageInfo = info;
    updatePageInfo(info, tab.url);
  } else {
    pageInfoEl.textContent = 'Navigate to a Zotero page to use this feature.';
    sendItemBtn.disabled = true;
  }

  await loadNotebooks();

  // Restore last selected notebook
  if (settings.defaultNotebookId) {
    notebookSelect.value = settings.defaultNotebookId;
  }

  // Listen for batch progress from background
  chrome.runtime.onMessage.addListener((msg) => {
    if (msg.type === 'BATCH_PROGRESS') {
      updateProgress(msg.payload as BatchProgress);
    }
  });
}

// ─── Notebooks ────────────────────────────────────────────────────────────────

async function loadNotebooks() {
  notebookSelect.innerHTML = '<option value="">Loading…</option>';
  notebookSelect.disabled = true;
  refreshBtn.disabled = true;

  try {
    const res = await chrome.runtime.sendMessage({ type: 'GET_NOTEBOOKS' });
    const notebooks: NotebookInfo[] = res?.notebooks ?? [];

    notebookSelect.innerHTML = '';
    if (!notebooks.length) {
      notebookSelect.innerHTML = '<option value="">No notebooks found</option>';
    } else {
      for (const nb of notebooks) {
        const opt = document.createElement('option');
        opt.value = nb.id;
        opt.textContent = nb.title;
        notebookSelect.appendChild(opt);
      }
    }
  } catch {
    notebookSelect.innerHTML = '<option value="">Error loading notebooks</option>';
  } finally {
    notebookSelect.disabled = false;
    refreshBtn.disabled = false;
  }

  notebookSelect.addEventListener('change', () => {
    saveSettings({ defaultNotebookId: notebookSelect.value });
  });
}

async function handleCreateNotebook() {
  const title = prompt('New notebook name:');
  if (!title) return;
  createNbBtn.disabled = true;
  createNbBtn.textContent = 'Creating…';

  try {
    const nb: NotebookInfo = await chrome.runtime.sendMessage({
      type: 'CREATE_NOTEBOOK',
      payload: { title },
    });
    const opt = document.createElement('option');
    opt.value = nb.id;
    opt.textContent = nb.title;
    notebookSelect.appendChild(opt);
    notebookSelect.value = nb.id;
    saveSettings({ defaultNotebookId: nb.id });
    showBanner('success', `Notebook "${title}" created`);
  } catch (err) {
    showBanner('error', `Could not create notebook: ${err}`);
  } finally {
    createNbBtn.disabled = false;
    createNbBtn.textContent = '+ Create new notebook';
  }
}

// ─── Send item ────────────────────────────────────────────────────────────────

async function handleSendItem() {
  if (!currentPageInfo || !activeTabId) return;

  const notebookId = notebookSelect.value;
  if (!notebookId) {
    showBanner('error', 'Please select a destination notebook');
    return;
  }

  sendItemBtn.disabled = true;
  sendItemBtn.textContent = 'Sending…';

  const isCollection = currentPageInfo.pageType === 'collection';

  try {
    if (isCollection) {
      progressSection.classList.remove('hidden');
      const settings = await getSettings();
      await chrome.runtime.sendMessage({
        type: 'SEND_COLLECTION',
        payload: {
          pageInfo: currentPageInfo,
          notebookId,
          limitItems: settings.batchLimit,
        },
      });
    } else {
      const result = await chrome.runtime.sendMessage({
        type: 'SEND_ITEM',
        payload: { pageInfo: currentPageInfo, notebookId },
      });
      if (result?.success) {
        showBanner('success', `Sent as ${result.sourceType}`);
      } else {
        showBanner('error', result?.error ?? 'Send failed');
      }
    }
  } catch (err) {
    showBanner('error', String(err));
  } finally {
    sendItemBtn.disabled = false;
    sendItemBtn.textContent = isCollection ? 'Send collection to NotebookLM' : 'Send to NotebookLM';
  }
}

// ─── UI helpers ───────────────────────────────────────────────────────────────

function updatePageInfo(info: ReturnType<typeof detectZoteroPage>, url: string) {
  if (info.pageType === 'item') {
    pageInfoEl.textContent = `Item: ${info.itemKey}`;
    sendItemBtn.textContent = 'Send to NotebookLM';
    sendItemBtn.disabled = false;
  } else if (info.pageType === 'collection') {
    pageInfoEl.textContent = `Collection: ${info.collectionKey}`;
    sendItemBtn.textContent = 'Send collection to NotebookLM';
    sendItemBtn.disabled = false;
  } else if (info.pageType === 'library') {
    pageInfoEl.textContent = 'Library view — open an item or collection';
    sendItemBtn.disabled = true;
  } else {
    pageInfoEl.textContent = 'Not a recognized Zotero page';
    sendItemBtn.disabled = true;
  }
}

type BannerType = 'success' | 'error' | 'info';
function showBanner(type: BannerType, msg: string) {
  statusBanner.textContent = msg;
  statusBanner.className = `status-banner status-${type}`;
  setTimeout(() => statusBanner.classList.add('hidden'), 5000);
}

function updateProgress(p: BatchProgress) {
  const pct = p.total > 0 ? Math.round((p.processed / p.total) * 100) : 0;
  progressBar.style.width = `${pct}%`;
  progressText.textContent = `${p.processed} / ${p.total} (${p.succeeded} OK, ${p.failed} failed)`;

  const last = p.results[p.results.length - 1];
  if (last) {
    const line = document.createElement('div');
    line.className = `log-line log-${last.status}`;
    line.textContent = `${last.status === 'success' ? '✓' : last.status === 'fallback' ? '~' : '✗'} ${last.title}`;
    progressLog.appendChild(line);
    progressLog.scrollTop = progressLog.scrollHeight;
  }

  if (p.done) {
    showBanner(
      p.failed > 0 ? 'error' : 'success',
      `Done: ${p.succeeded} sent, ${p.fallback} fallback, ${p.failed} failed`,
    );
  }
}

init();
