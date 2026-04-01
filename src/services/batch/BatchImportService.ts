/**
 * BatchImportService
 * Processes multiple Zotero items sequentially, sending each to NotebookLM.
 * Reports progress per item and respects the 50-source-per-notebook limit.
 */
import { ItemMetadata, BatchProgress, ItemResult, ItemStatus } from '../../types';
import { NotebookProvider } from '../notebooklm/NotebookProvider';
import { resolveSource, PipelineContext } from '../pipeline/SourceResolutionPipeline';
import { createLogger } from '../../utils/Logger';
import { sleep } from '../../utils/timeout';

const logger = createLogger('BatchImport');
export const NOTEBOOKLM_SOURCE_LIMIT = 50;

export type ProgressCallback = (progress: BatchProgress) => void;

export interface BatchImportOptions {
  notebookId: string;
  items: ItemMetadata[];
  pipelineCtx: PipelineContext;
  provider: NotebookProvider;
  /** Delay between items to avoid hammering NotebookLM */
  delayBetweenItems?: number;
  /** Max items to process (default: NOTEBOOKLM_SOURCE_LIMIT) */
  limit?: number;
  onProgress?: ProgressCallback;
}

export async function runBatchImport(opts: BatchImportOptions): Promise<BatchProgress> {
  const {
    notebookId,
    items,
    pipelineCtx,
    provider,
    delayBetweenItems = 2000,
    limit = NOTEBOOKLM_SOURCE_LIMIT,
    onProgress,
  } = opts;

  const itemsToProcess = items.slice(0, limit);
  const progress: BatchProgress = {
    total: itemsToProcess.length,
    processed: 0,
    succeeded: 0,
    fallback: 0,
    failed: 0,
    currentItem: null,
    results: [],
    done: false,
  };

  logger.info(
    `Starting batch import: ${itemsToProcess.length} items (limit=${limit}) → notebook ${notebookId}`,
  );

  for (const meta of itemsToProcess) {
    progress.currentItem = meta.title;
    onProgress?.(cloneProgress(progress));

    const result = await processOneItem(meta, notebookId, pipelineCtx, provider);
    progress.results.push(result);
    progress.processed++;

    if (result.status === 'success') progress.succeeded++;
    else if (result.status === 'fallback') progress.fallback++;
    else progress.failed++;

    logger.info(
      `[${result.status.toUpperCase()}] ${meta.title} — ${result.sourceType ?? result.error ?? ''}`,
    );

    onProgress?.(cloneProgress(progress));

    if (progress.processed < itemsToProcess.length) {
      await sleep(delayBetweenItems);
    }
  }

  progress.done = true;
  progress.currentItem = null;
  onProgress?.(cloneProgress(progress));

  logger.info(
    `Batch done: ${progress.succeeded} succeeded, ${progress.fallback} fallback, ${progress.failed} failed`,
  );
  return progress;
}

async function processOneItem(
  meta: ItemMetadata,
  notebookId: string,
  ctx: PipelineContext,
  provider: NotebookProvider,
): Promise<ItemResult> {
  try {
    const source = await resolveSource(meta, ctx);
    const isFallback = source.type !== 'pdf-zotero' && source.type !== 'pdf-oa';

    let addResult;
    if (source.pdfBlob && source.filename) {
      addResult = await provider.addPdfSource(notebookId, source.pdfBlob, source.filename);
    } else if (source.url) {
      addResult = await provider.addUrlSource(notebookId, source.url);
    } else {
      return makeResult(meta, 'failed', undefined, 'Resolved source has neither blob nor URL');
    }

    if (!addResult.success) {
      return makeResult(meta, 'failed', source.type, addResult.error);
    }

    return makeResult(meta, isFallback ? 'fallback' : 'success', source.type);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return makeResult(meta, 'failed', undefined, msg);
  }
}

function makeResult(
  meta: ItemMetadata,
  status: ItemStatus,
  sourceType?: ItemResult['sourceType'],
  error?: string,
): ItemResult {
  return { itemKey: meta.itemKey, title: meta.title, status, sourceType, error };
}

function cloneProgress(p: BatchProgress): BatchProgress {
  return { ...p, results: [...p.results] };
}

/**
 * Splits items into batches respecting the NotebookLM source limit.
 * Useful when a collection exceeds the limit and the user wants to create multiple notebooks.
 */
export function splitIntoBatches<T>(items: T[], batchSize: number): T[][] {
  const batches: T[][] = [];
  for (let i = 0; i < items.length; i += batchSize) {
    batches.push(items.slice(i, i + batchSize));
  }
  return batches;
}
