/**
 * PaddleOCR only (pip). No Tesseract.
 * Scanned/image bank & credit card PDFs → fullText → unified extractors.
 */
import { execFile } from 'child_process';
import { promisify } from 'util';
import { cleanOcrText26AS } from './ocr-postprocess';
import sharp from 'sharp';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import {
  PaddleOcrError,
  resolvePaddlePython,
  resetPaddlePythonCache,
  validatePaddleOcrSetup,
  logPaddleOcrStartupStatus,
} from './paddleocr-config';

export {
  PaddleOcrError,
  validatePaddleOcrSetup,
  logPaddleOcrStartupStatus,
  resolvePaddlePython,
} from './paddleocr-config';

const execFileAsync = promisify(execFile);

const PADDLE_SCRIPT = path.join(process.cwd(), 'scripts', 'paddleocr_page.py');

/** Minimal normalization — no bank-specific layout rewriting. */
export function normalizeOcrFullText(text: string): string {
  return text
    .replace(/\r\n/g, '\n')
    .replace(/download https?:\/\/paddleocr[^\n]*/gi, '')
    .replace(/\[.*?\/.*?\]\s*download[^\n]*/gi, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/ {3,}/g, '  ')
    .trim();
}

async function preprocessForOcr(buffer: Buffer): Promise<Buffer> {
  return sharp(buffer)
    .greyscale()
    .normalize()
    .linear(1.2, -(128 * 0.25))
    .sharpen({ sigma: 1.2 })
    .png()
    .toBuffer();
}

async function ocrWithPaddleOCR(buffer: Buffer): Promise<string> {
  const pythonExe = await resolvePaddlePython();
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'paddleocr-'));
  const imagePath = path.join(tmpDir, 'page.png');

  try {
    const preprocessed = await preprocessForOcr(buffer);
    await fs.writeFile(imagePath, preprocessed);

    const { stdout, stderr } = await execFileAsync(
      pythonExe,
      [PADDLE_SCRIPT, imagePath, 'en'],
      { timeout: 180_000, maxBuffer: 30 * 1024 * 1024, encoding: 'utf8', windowsHide: true }
    );

    const errText = (stderr ?? '').trim();
    if (errText.includes('PaddleOCR not installed') || errText.includes('No module named')) {
      resetPaddlePythonCache();
      throw new PaddleOcrError(
        'PaddleOCR Python package missing. Install with: python -m pip install -r requirements-ocr.txt'
      );
    }
    if (errText.includes('PaddleOCR error:')) {
      throw new PaddleOcrError(errText);
    }

    const text = (stdout ?? '').trim();
    if (text.length < 10) {
      throw new PaddleOcrError(
        errText ||
          'PaddleOCR returned no usable text. Check scan quality (300 DPI recommended).'
      );
    }

    console.log('[OCR] PaddleOCR OK, length:', text.length);
    return text;
  } catch (err) {
    if (err instanceof PaddleOcrError) throw err;
    const msg = err instanceof Error ? err.message : String(err);
    throw new PaddleOcrError(`PaddleOCR failed: ${msg}`);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}

export async function ocrImageBuffer(buffer: Buffer): Promise<string> {
  console.log('[OCR] PaddleOCR (pip only)...');
  const rawText = await ocrWithPaddleOCR(buffer);
  const cleaned = cleanOcrText26AS(rawText);
  return normalizeOcrFullText(cleaned);
}

export async function ocrImages(
  buffers: Buffer[]
): Promise<{ pageNumber: number; text: string }[]> {
  const results: { pageNumber: number; text: string }[] = [];
  for (let i = 0; i < buffers.length; i++) {
    const text = await ocrImageBuffer(buffers[i]);
    results.push({ pageNumber: i + 1, text });
  }
  return results;
}

/** @deprecated Post-processing handled by unified bank extractors. */
export function postProcessICICIFormat(text: string): string {
  return text;
}
