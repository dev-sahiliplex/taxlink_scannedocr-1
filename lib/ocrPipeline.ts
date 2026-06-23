/**
 * Scanned PDF / image → page PNGs → PaddleOCR.
 * OCR always runs on rendered page images, never on PDF bytes directly.
 */
import fs from 'fs/promises';
import path from 'path';
import { pdfToImages } from './pdf';
import { ocrImages } from './ocr';
import { preprocessPageImages } from './preprocess';
import { writeArtifact } from './storage';
import { config } from './config';

export type PageImage = {
  pageNumber: number;
  buffer: Buffer;
  format: 'png';
};

export type OcrPageResult = {
  pageNumber: number;
  text: string;
};

export type OcrPipelineResult = {
  fullText: string;
  pages: PageImage[];
  ocrResults: OcrPageResult[];
  numPages: number;
};

export type OcrPipelineOptions = {
  jobId?: string;
  /** Save page PNG + OCR text artifacts (default: DEBUG_ARTIFACTS env). */
  savePageArtifacts?: boolean;
  pdfPassword?: string;
  /** Render scale passed to pdfToImages (default: PDF_OCR_SCALE env or 3000). */
  scale?: number;
};

const IMAGE_EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'gif', 'bmp', 'tiff', 'webp']);

export function isImageFile(filePath: string): boolean {
  const ext = path.extname(filePath).toLowerCase().replace(/^\./, '');
  return IMAGE_EXTENSIONS.has(ext);
}

function resolveOcrScale(scale?: number): number {
  if (scale !== undefined) return scale;
  const fromEnv = process.env.PDF_OCR_SCALE;
  if (fromEnv) {
    const parsed = parseInt(fromEnv, 10);
    if (!Number.isNaN(parsed) && parsed > 0) return parsed;
  }
  return 3000;
}

/**
 * Step 1: Convert an image file or scanned PDF into one PNG buffer per page.
 * Page numbers are 1-based and preserved through OCR.
 */
export async function convertFileToPageImages(
  filePath: string,
  options: Pick<OcrPipelineOptions, 'pdfPassword' | 'scale'> = {}
): Promise<PageImage[]> {
  const scale = resolveOcrScale(options.scale);

  if (isImageFile(filePath)) {
    const buffer = await fs.readFile(filePath);
    return [{ pageNumber: 1, buffer, format: 'png' }];
  }

  const buffers = await pdfToImages(filePath, scale, options.pdfPassword);
  return buffers.map((buffer, index) => ({
    pageNumber: index + 1,
    buffer,
    format: 'png' as const,
  }));
}

async function persistPageArtifacts(jobId: string, pages: PageImage[]): Promise<void> {
  const { insertArtifact } = await import('./db');
  for (const page of pages) {
    const artifactPath = await writeArtifact(
      jobId,
      'page_image',
      page.pageNumber,
      page.buffer,
      'png'
    );
    await insertArtifact(jobId, 'page_image', artifactPath, page.pageNumber);
  }
}

async function persistOcrTextArtifacts(
  jobId: string,
  ocrResults: OcrPageResult[]
): Promise<void> {
  const { insertArtifact } = await import('./db');
  for (const result of ocrResults) {
    const artifactPath = await writeArtifact(
      jobId,
      'ocr_text',
      result.pageNumber,
      Buffer.from(result.text, 'utf8'),
      'txt'
    );
    await insertArtifact(jobId, 'ocr_text', artifactPath, result.pageNumber);
  }
}

/**
 * Full OCR pipeline:
 *   file → page PNGs → PaddleOCR (per page) → joined fullText
 */
export async function runOcrPipeline(
  filePath: string,
  options: OcrPipelineOptions = {}
): Promise<OcrPipelineResult> {
  const {
    jobId,
    savePageArtifacts = config.debugArtifacts,
    pdfPassword,
    scale,
  } = options;

  console.log('[OCR Pipeline] Step 1: PDF/image → page PNGs');
  const pages = await convertFileToPageImages(filePath, { pdfPassword, scale });
  console.log(`[OCR Pipeline] Generated ${pages.length} page image(s)`);

  if (savePageArtifacts && jobId && pages.length > 0) {
    console.log('[OCR Pipeline] Saving page PNG artifacts');
    await persistPageArtifacts(jobId, pages);
  }

  console.log('[OCR Pipeline] Step 2: PaddleOCR on page images');
  const preprocessed = await preprocessPageImages(pages.map((p) => p.buffer));
  const ocrResults = await ocrImages(preprocessed);

  if (savePageArtifacts && jobId && ocrResults.length > 0) {
    await persistOcrTextArtifacts(jobId, ocrResults);
  }

  const fullText = ocrResults.map((r) => r.text).join('\n\n');
  console.log(`[OCR Pipeline] Step 3: Joined OCR text (${fullText.length} chars)`);

  return {
    fullText,
    pages,
    ocrResults,
    numPages: pages.length,
  };
}
