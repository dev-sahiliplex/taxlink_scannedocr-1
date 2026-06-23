/**
 * Path2D and ImageData are required by pdfjs-dist in Node but not provided by the environment.
 * Set them as early as possible so any eager load of pdfjs sees them.
 */
if (typeof globalThis !== 'undefined') {
  const g = globalThis as unknown as { Path2D?: unknown; ImageData?: unknown };
  try {
    const path2d = require('path2d');
    if (typeof g.Path2D === 'undefined') g.Path2D = path2d.Path2D;
  } catch {
    // path2d may be unavailable in some bundling contexts; pdf.ts will apply full polyfill
  }
  try {
    const canvas = require('canvas');
    if (typeof g.ImageData === 'undefined') g.ImageData = canvas.ImageData;
  } catch {
    // canvas may be unavailable; pdf.ts will set when rendering
  }
}

/**
 * Polyfill for Promise.withResolvers (Node.js 22+). Import this before any code that may use it.
 */
if (typeof (Promise as unknown as { withResolvers?: unknown }).withResolvers === 'undefined') {
  (Promise as unknown as {
    withResolvers: <T>() => { promise: Promise<T>; resolve: (v: T | PromiseLike<T>) => void; reject: (r?: unknown) => void };
  }).withResolvers = function withResolvers<T>() {
    let resolve!: (value: T | PromiseLike<T>) => void;
    let reject!: (reason?: unknown) => void;
    const promise = new Promise<T>((res, rej) => {
      resolve = res;
      reject = rej;
    });
    return { promise, resolve, reject };
  };
}
