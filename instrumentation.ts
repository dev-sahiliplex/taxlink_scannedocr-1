/**
 * Polyfill for Promise.withResolvers (Node.js 22+). Loaded before the server starts.
 */
if (typeof (Promise as unknown as { withResolvers?: unknown }).withResolvers === 'undefined') {
  (Promise as unknown as { withResolvers: <T>() => { promise: Promise<T>; resolve: (v: T | PromiseLike<T>) => void; reject: (r?: unknown) => void } }).withResolvers = function withResolvers<T>() {
    let resolve!: (value: T | PromiseLike<T>) => void;
    let reject!: (reason?: unknown) => void;
    const promise = new Promise<T>((res, rej) => {
      resolve = res;
      reject = rej;
    });
    return { promise, resolve, reject };
  };
}

export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { loadDotEnv } = await import('./lib/env');
    loadDotEnv();
    const { logPaddleOcrStartupStatus } = await import('./lib/ocr');
    await logPaddleOcrStartupStatus();
  }
}
