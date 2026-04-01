/**
 * ⚠️  FRAGILE LAYER — READ BEFORE MODIFYING ⚠️
 *
 * NotebookLM does not have a public API. This file contains all CSS selectors
 * and DOM strategies used to automate it. Google can change this UI at any time.
 *
 * MAINTENANCE NOTES:
 * - All selectors are centralised HERE so there is a single point of update.
 * - Each selector has a comment describing what element it targets.
 * - If automation breaks, open https://notebooklm.google.com in DevTools and
 *   inspect the corresponding element to find the new selector.
 * - The order of selectors in arrays represents priority (first match wins).
 *
 * Last verified: 2024-Q4 NotebookLM UI
 */

export const NLMSEL = {
  // ── Notebook list page ──────────────────────────────────────────────────
  /** Container that holds the list of notebook cards */
  notebookList: [
    'notebook-list',
    '[data-testid="notebook-list"]',
    '.notebooks-list',
    'ul.projects-list',
  ],

  /** Individual notebook card */
  notebookCard: [
    'notebook-card',
    '[data-testid="notebook-card"]',
    '.notebook-item',
    'li.project-item',
    'a.notebook-card',
  ],

  /** Title text inside a notebook card */
  notebookCardTitle: [
    '.notebook-title',
    '[data-testid="notebook-title"]',
    'h3.title',
    '.project-title',
    'span.title',
  ],

  /** Button or link to open a specific notebook */
  notebookCardLink: ['a', 'button'],

  /** "New notebook" / "Create notebook" button on the home page */
  createNotebookButton: [
    'button[aria-label="New notebook"]',
    'button[aria-label="Create notebook"]',
    '[data-testid="new-notebook-button"]',
    'button.new-notebook',
    'button.create-notebook',
  ],

  /** Input field for the new notebook title in the creation dialog */
  newNotebookTitleInput: [
    'input[aria-label="Notebook title"]',
    'input[placeholder*="title" i]',
    'input[placeholder*="nombre" i]',
    '[data-testid="notebook-title-input"]',
    'mat-dialog-container input[type="text"]',
  ],

  /** Confirm button inside the new notebook dialog */
  newNotebookConfirm: [
    'button[type="submit"]',
    'button[aria-label="Create"]',
    'button[aria-label="Crear"]',
    '.confirm-button',
    'mat-dialog-container button.primary',
  ],

  // ── Inside a notebook page ───────────────────────────────────────────────
  /** "Add source" / "+" button inside an open notebook */
  addSourceButton: [
    'button[aria-label="Add source"]',
    'button[aria-label="Agregar fuente"]',
    '[data-testid="add-source-button"]',
    'button.add-source',
    'button[jsname]',  // Google often uses jsname attributes
    'button.add-button',
  ],

  /** Dialog / panel that appears after clicking Add source */
  addSourceDialog: [
    'mat-dialog-container',
    '[role="dialog"]',
    '.add-source-dialog',
    '[data-testid="source-dialog"]',
  ],

  /** Tab or button to select URL source type */
  sourceTypeUrlTab: [
    'button[aria-label="Website URL"]',
    'button[aria-label="URL del sitio web"]',
    '[data-testid="url-source-tab"]',
    'button.url-tab',
  ],

  /** URL text input field in the add-source dialog */
  sourceUrlInput: [
    'input[type="url"]',
    'input[placeholder*="URL" i]',
    'input[placeholder*="https" i]',
    '[data-testid="source-url-input"]',
    'mat-dialog-container input',
  ],

  /** File input for uploading PDF sources */
  sourceFileInput: [
    'input[type="file"][accept*="pdf"]',
    'input[type="file"]',
    '[data-testid="source-file-input"]',
  ],

  /** The "Insert" / "Add" / "Confirm" button inside the add-source dialog */
  sourceConfirmButton: [
    'button[type="submit"]',
    'button[aria-label="Insert"]',
    'button[aria-label="Insertar"]',
    'button[aria-label="Add"]',
    '[data-testid="source-confirm-button"]',
    'mat-dialog-container button.primary',
  ],

  /** Spinner or loading indicator while a source is being added */
  sourceLoadingIndicator: [
    'mat-progress-spinner',
    '.loading-spinner',
    '[aria-busy="true"]',
    '.progress-indicator',
  ],

  /** Element indicating the source was added successfully */
  sourceSuccessIndicator: [
    '.source-item',
    '[data-testid="source-item"]',
    '.added-source',
  ],
} as const;

/**
 * Returns the first element that matches any of the given selectors.
 * Tries them in order — first match wins.
 */
export function queryFirst(
  selectors: readonly string[],
  root: Document | Element = document,
): Element | null {
  for (const sel of selectors) {
    try {
      const el = root.querySelector(sel);
      if (el) return el;
    } catch {
      // Invalid selector — skip silently
    }
  }
  return null;
}

/** Same as queryFirst but returns all matching elements from first matching selector */
export function queryAll(
  selectors: readonly string[],
  root: Document | Element = document,
): Element[] {
  for (const sel of selectors) {
    try {
      const els = Array.from(root.querySelectorAll(sel));
      if (els.length) return els;
    } catch {
      // Invalid selector — skip silently
    }
  }
  return [];
}
