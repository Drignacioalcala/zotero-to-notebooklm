/** Returns a promise that rejects after `ms` milliseconds */
export function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  const timeout = new Promise<never>((_, reject) =>
    setTimeout(() => reject(new Error(`Timeout after ${ms}ms: ${label}`)), ms),
  );
  return Promise.race([promise, timeout]);
}

/** Waits for `ms` milliseconds */
export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Polls a predicate every `interval` ms until it returns truthy or `timeout` ms elapses.
 * Useful for waiting for DOM elements to appear.
 */
export async function waitUntil(
  predicate: () => boolean | null | undefined,
  { interval = 200, timeout = 10000 }: { interval?: number; timeout?: number } = {},
): Promise<void> {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (predicate()) return;
    await sleep(interval);
  }
  throw new Error(`waitUntil timed out after ${timeout}ms`);
}
