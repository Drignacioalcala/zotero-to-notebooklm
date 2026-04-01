import { splitIntoBatches, NOTEBOOKLM_SOURCE_LIMIT } from '../src/services/batch/BatchImportService';

describe('splitIntoBatches', () => {
  it('returns one batch when items fit within limit', () => {
    const items = Array.from({ length: 10 }, (_, i) => i);
    const batches = splitIntoBatches(items, NOTEBOOKLM_SOURCE_LIMIT);
    expect(batches).toHaveLength(1);
    expect(batches[0]).toHaveLength(10);
  });

  it('splits correctly when items exceed limit', () => {
    const items = Array.from({ length: 120 }, (_, i) => i);
    const batches = splitIntoBatches(items, NOTEBOOKLM_SOURCE_LIMIT);
    expect(batches).toHaveLength(3); // 50, 50, 20
    expect(batches[0]).toHaveLength(50);
    expect(batches[1]).toHaveLength(50);
    expect(batches[2]).toHaveLength(20);
  });

  it('returns empty array for empty input', () => {
    expect(splitIntoBatches([], 50)).toHaveLength(0);
  });

  it('handles exactly one full batch', () => {
    const items = Array.from({ length: 50 }, (_, i) => i);
    const batches = splitIntoBatches(items, 50);
    expect(batches).toHaveLength(1);
    expect(batches[0]).toHaveLength(50);
  });

  it('respects custom batch size', () => {
    const items = Array.from({ length: 10 }, (_, i) => i);
    const batches = splitIntoBatches(items, 3);
    expect(batches).toHaveLength(4); // 3, 3, 3, 1
    expect(batches[3]).toHaveLength(1);
  });
});
