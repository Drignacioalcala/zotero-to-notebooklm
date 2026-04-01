/**
 * NotebookProvider — abstract interface for any NotebookLM backend.
 * The only implementation for the MVP is NotebookLMWebAdapter (DOM automation).
 * Replace this with an official API adapter when/if one becomes available.
 */
import { NotebookInfo, AddSourceResult } from '../../types';

export interface NotebookProvider {
  /** Returns the list of notebooks visible to the authenticated user */
  listNotebooks(): Promise<NotebookInfo[]>;

  /** Creates a new notebook and returns its info */
  createNotebook(title: string): Promise<NotebookInfo>;

  /** Adds a URL as a source to the given notebook */
  addUrlSource(notebookId: string, url: string): Promise<AddSourceResult>;

  /**
   * Uploads a PDF blob as a source to the given notebook.
   * @param filename  The suggested filename (e.g. "2023_Smith_Title_DOI.pdf")
   */
  addPdfSource(notebookId: string, blob: Blob, filename: string): Promise<AddSourceResult>;
}
