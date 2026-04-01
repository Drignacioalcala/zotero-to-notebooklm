import { getSettings, saveSettings } from '../utils/storage';
import { DEFAULT_SETTINGS } from '../types';

const el = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const form = el<HTMLFormElement>('options-form');
const banner = el('save-banner');
const resetBtn = el<HTMLButtonElement>('reset-btn');

async function loadSettings() {
  const s = await getSettings();
  (el('zoteroApiKey') as HTMLInputElement).value = s.zoteroApiKey;
  (el('zoteroUserId') as HTMLInputElement).value = s.zoteroUserId;
  (el('unpaywallEmail') as HTMLInputElement).value = s.unpaywallEmail;
  (el('namingFormat') as HTMLInputElement).value = s.namingFormat;
  (el('preferPdf') as HTMLInputElement).checked = s.preferPdf;
  (el('batchLimit') as HTMLInputElement).value = String(s.batchLimit);
  (el('notebooklmActionDelay') as HTMLInputElement).value = String(s.notebooklmActionDelay);
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  await saveSettings({
    zoteroApiKey: (el('zoteroApiKey') as HTMLInputElement).value.trim(),
    zoteroUserId: (el('zoteroUserId') as HTMLInputElement).value.trim(),
    unpaywallEmail: (el('unpaywallEmail') as HTMLInputElement).value.trim(),
    namingFormat: (el('namingFormat') as HTMLInputElement).value.trim(),
    preferPdf: (el('preferPdf') as HTMLInputElement).checked,
    batchLimit: parseInt((el('batchLimit') as HTMLInputElement).value, 10),
    notebooklmActionDelay: parseInt((el('notebooklmActionDelay') as HTMLInputElement).value, 10),
  });
  showBanner('success', 'Settings saved!');
});

resetBtn.addEventListener('click', async () => {
  if (!confirm('Reset all settings to defaults?')) return;
  await saveSettings(DEFAULT_SETTINGS);
  await loadSettings();
  showBanner('info', 'Settings reset to defaults');
});

function showBanner(type: 'success' | 'error' | 'info', msg: string) {
  banner.textContent = msg;
  banner.className = `banner banner-${type}`;
  setTimeout(() => banner.classList.add('hidden'), 3000);
}

loadSettings();
