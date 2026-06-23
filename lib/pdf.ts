/**
 * PDF rendering for OCR.
 * This file intentionally does not extract text layers from PDFs.
 */
import fs from 'fs/promises';
import os from 'os';
import path from 'path';

const PDF_PRIVATE_USE_WARNING_RE = /Warning:\s*Ran out of space in font private use area\.?/i;

let suppressionDepth = 0;
let originalWarn: typeof console.warn | null = null;
let originalLog: typeof console.log | null = null;

function shouldSuppressPdfWarning(args: any[]): boolean {
  const message = args
    .map((arg) => {
      if (typeof arg === 'string') return arg;
      if (arg instanceof Error) return arg.message;
      return '';
    })
    .join(' ');

  return PDF_PRIVATE_USE_WARNING_RE.test(message);
}

async function withSuppressedPdfWarnings<T>(fn: () => Promise<T>): Promise<T> {
  if (suppressionDepth === 0) {
    originalWarn = console.warn;
    originalLog = console.log;

    console.warn = (...args: any[]) => {
      if (shouldSuppressPdfWarning(args)) return;
      if (originalWarn) originalWarn(...args);
    };

    console.log = (...args: any[]) => {
      if (shouldSuppressPdfWarning(args)) return;
      if (originalLog) originalLog(...args);
    };
  }

  suppressionDepth += 1;

  try {
    return await fn();
  } finally {
    suppressionDepth = Math.max(0, suppressionDepth - 1);
    if (suppressionDepth === 0) {
      if (originalWarn) console.warn = originalWarn;
      if (originalLog) console.log = originalLog;
      originalWarn = null;
      originalLog = null;
    }
  }
}

async function loadPdfjs() {
  const pdfjsLib = await import('pdfjs-dist/legacy/build/pdf.mjs' as any).catch(
    () => import('pdfjs-dist' as any)
  );
  return (pdfjsLib as any).default ?? pdfjsLib;
}

async function openPdf(filePath: string, password?: string): Promise<any> {
  const lib = await loadPdfjs();
  const data = new Uint8Array(await fs.readFile(filePath));
  const verbosity = lib?.VerbosityLevel?.ERRORS;

  try {
    const task = lib.getDocument({
      data,
      disableFontFace: true,
      ...(password ? { password } : {}),
      ...(verbosity !== undefined ? { verbosity } : {}),
    });
    return await withSuppressedPdfWarnings(() => task.promise);
  } catch (err: any) {
    const isPasswordErr = err.name === 'PasswordException' || err.code === 1 || err.code === 2;
    if (isPasswordErr) {
      if (password) {
        throw new Error('PDF_WRONG_PASSWORD: The password you entered is incorrect. Please try again.');
      }
      throw new Error('PDF_ENCRYPTED: This PDF is password-protected. Please provide the password.');
    }
    throw err;
  }
}

export async function getPdfPageCount(filePath: string, password?: string): Promise<number> {
  const doc = await openPdf(filePath, password);
  return doc.numPages ?? 0;
}

export async function pdfToImages(filePath: string, scale = 3000, password?: string): Promise<Buffer[]> {
  if (process.platform === 'linux') {
    return pdfToImagesViaPdfjs(filePath, scale, password);
  }
  return pdfToImagesViaPoppler(filePath, scale, password);
}

async function pdfToImagesViaPdfjs(filePath: string, scale = 3000, password?: string): Promise<Buffer[]> {
  console.log('[PDF] Rendering pages with pdfjs-dist');

  const { createCanvas } = await import('canvas' as any);
  const pdfDoc = await openPdf(filePath, password);
  const buffers: Buffer[] = [];

  for (let pageNumber = 1; pageNumber <= pdfDoc.numPages; pageNumber++) {
    const page = await pdfDoc.getPage(pageNumber);
    const viewport = page.getViewport({ scale: scale / 1000 });
    const canvas = createCanvas(viewport.width, viewport.height);
    const context = canvas.getContext('2d');

    await withSuppressedPdfWarnings(() =>
      page.render({
        canvasContext: context as any,
        viewport,
      }).promise
    );

    buffers.push(canvas.toBuffer('image/png'));
    console.log(`[PDF] Rendered page ${pageNumber}/${pdfDoc.numPages}`);
  }

  return buffers;
}

async function pdfToImagesViaPoppler(filePath: string, scale = 3000, password?: string): Promise<Buffer[]> {
  console.log('[PDF] Rendering pages with pdf-poppler');
  const pdf = require('pdf-poppler');
  const pageCount = await getPdfPageCount(filePath, password);
  if (pageCount === 0) return [];

  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'scannedocr-pdf-'));
  const outPrefix = 'page';

  try {
    await pdf.convert(filePath, {
      format: 'png',
      out_dir: tmpDir,
      out_prefix: outPrefix,
      scale,
      page: null,
      ...(password ? { user_pw: password } : {}),
    });

    const buffers: Buffer[] = [];
    for (let pageNumber = 1; pageNumber <= pageCount; pageNumber++) {
      const unpadded = path.join(tmpDir, `${outPrefix}-${pageNumber}.png`);
      const padded = path.join(tmpDir, `${outPrefix}-${String(pageNumber).padStart(2, '0')}.png`);
      let pagePath = unpadded;

      try {
        await fs.access(unpadded);
      } catch {
        pagePath = padded;
      }

      const buffer = await fs.readFile(pagePath);
      if (buffer.length < 8 || buffer[0] !== 0x89 || buffer[1] !== 0x50 || buffer[2] !== 0x4e || buffer[3] !== 0x47) {
        throw new Error(`PDF_RENDER_ERROR: Page ${pageNumber} image is invalid or corrupt.`);
      }
      buffers.push(buffer);
    }

    return buffers;
  } catch (err: any) {
    if (err.message?.toLowerCase().includes('incorrect password') || err.message?.toLowerCase().includes('wrong password')) {
      throw new Error('PDF_WRONG_PASSWORD: The password you entered is incorrect. Please try again.');
    }
    if (err.message?.includes('encrypted') || err.message?.includes('password')) {
      throw new Error('PDF_ENCRYPTED: This PDF is password-protected or encrypted. Please provide the password.');
    }
    if (err.message?.startsWith('PDF_')) throw err;
    throw new Error(`PDF_RENDER_ERROR: Failed to render PDF pages. ${err instanceof Error ? err.message : String(err)}`);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}
