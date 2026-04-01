// ─── Zotero item metadata ────────────────────────────────────────────────────

export interface ItemMetadata {
  itemKey: string;
  itemType: string;
  title: string;
  authors: string[]; // "LastName, FirstName"
  year: string | null;
  journal: string | null;
  doi: string | null;
  pmid: string | null;
  url: string | null;
  abstractNote: string | null;
  // Identifies whether we're in a user library or group library
  libraryType: 'user' | 'group';
  libraryId: string;
}

export interface ZoteroAttachment {
  itemKey: string;
  title: string;
  contentType: string; // e.g. "application/pdf"
  url: string | null; // link-type attachment
  parentKey: string;
}

// ─── Source resolution ───────────────────────────────────────────────────────

export type SourceType = 'pdf-zotero' | 'pdf-oa' | 'url-oa' | 'url-pubmed' | 'url-doi' | 'url-item';

export interface ResolvedSource {
  type: SourceType;
  /** If PDF, the blob to upload; if URL, this is null */
  pdfBlob: Blob | null;
  /** Suggested filename when uploading as PDF */
  filename: string | null;
  /** URL to add as source when no PDF blob available */
  url: string | null;
  /** Human-readable description for logs */
  description: string;
}

export interface OAResult {
  hasPdf: boolean;
  pdfUrl: string | null;
  landingPageUrl: string | null;
  isOA: boolean;
}

// ─── NotebookLM ──────────────────────────────────────────────────────────────

export interface NotebookInfo {
  id: string;
  title: string;
  sourceCount: number;
}

export interface AddSourceResult {
  success: boolean;
  error?: string;
}

// ─── Batch processing ────────────────────────────────────────────────────────

export type ItemStatus = 'pending' | 'processing' | 'success' | 'fallback' | 'failed';

export interface ItemResult {
  itemKey: string;
  title: string;
  status: ItemStatus;
  sourceType?: SourceType;
  error?: string;
}

export interface BatchProgress {
  total: number;
  processed: number;
  succeeded: number;
  fallback: number;
  failed: number;
  currentItem: string | null;
  results: ItemResult[];
  done: boolean;
}

// ─── Extension settings ──────────────────────────────────────────────────────

export interface ExtensionSettings {
  zoteroApiKey: string;
  zoteroUserId: string;
  unpaywallEmail: string;
  /** Default notebook ID to send sources to */
  defaultNotebookId: string | null;
  /** Max items per batch send (NotebookLM hard limit: 50 sources/notebook) */
  batchLimit: number;
  /** File naming format: e.g. "YYYY_Author_Title_DOI" */
  namingFormat: string;
  /** Whether to prefer PDF over URL when both are available */
  preferPdf: boolean;
  /** Delay between NotebookLM actions to avoid rate limits (ms) */
  notebooklmActionDelay: number;
}

export const DEFAULT_SETTINGS: ExtensionSettings = {
  zoteroApiKey: '',
  zoteroUserId: '',
  unpaywallEmail: '',
  defaultNotebookId: null,
  batchLimit: 50,
  namingFormat: 'YYYY_Author_Title_DOI',
  preferPdf: true,
  notebooklmActionDelay: 2000,
};

// ─── Message passing (background <-> content scripts) ───────────────────────

export type MessageType =
  | 'GET_NOTEBOOKS'
  | 'CREATE_NOTEBOOK'
  | 'ADD_URL_SOURCE'
  | 'ADD_PDF_SOURCE'
  | 'NOTEBOOKLM_READY'
  | 'FETCH_PDF'
  | 'RESOLVE_OA'
  | 'GET_ITEM_METADATA'
  | 'SEND_ITEM'
  | 'SEND_COLLECTION'
  | 'BATCH_PROGRESS'
  | 'ERROR';

export interface ExtensionMessage {
  type: MessageType;
  payload?: unknown;
}

export interface GetNotebooksResponse {
  notebooks: NotebookInfo[];
  error?: string;
}

export interface FetchPdfResponse {
  base64: string | null;
  contentType: string | null;
  error?: string;
}
