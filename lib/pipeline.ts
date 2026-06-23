/**
 * End-to-end scanned/image pipeline:
 *
 * Scanned PDF / image PDF -> page PNGs -> PaddleOCR -> bank/credit-card JSON.
 *
 * This module intentionally does not use digital PDF text-layer extraction.
 */
import './polyfills';
import { runOcrPipeline, isImageFile } from './ocrPipeline';
import { extractFromImageOcr } from './extract';
import type { ExtractionResult } from './schemas';
import { config } from './config';
import { loadDotEnv } from './env';

function appendOcrQualityWarnings(fullText: string, warnings: string[], source: 'IMAGE' | 'PDF'): void {
  if (fullText.trim().length < 50) {
    warnings.push(
      `${source}_LOW_QUALITY: OCR produced very little text. Upload a higher resolution scan (300 DPI recommended).`
    );
  } else if (fullText.trim().length < 200) {
    warnings.push(
      `${source}_POOR_QUALITY: OCR extracted limited text. Consider a higher resolution upload.`
    );
  }

  const garbledPattern = /[^\w\s\d.,\-\/()]{3,}/g;
  const garbledMatches = fullText.match(garbledPattern);
  if (garbledMatches && garbledMatches.length > 10) {
    warnings.push(
      `${source}_POOR_QUALITY: Many unrecognizable characters detected - scan may be blurry or low contrast.`
    );
  }
}

export type PipelineResult =
  | {
      success: true;
      text: string;
      numPages: number;
      documentType: string;
      result: ExtractionResult;
      confidence: number;
      warnings: string[];
    }
  | {
      success: false;
      error: string;
      warnings: string[];
    };

export type PipelineOptions = {
  jobId?: string;
  saveDebugArtifacts?: boolean;
  expectedDocumentType?: 'bank_statement' | 'credit_card';
  pdfPassword?: string;
};

export async function runPipeline(
  filePath: string,
  options: PipelineOptions = {}
): Promise<PipelineResult> {
  loadDotEnv();
  const warnings: string[] = [];
  const {
    jobId,
    saveDebugArtifacts = config.debugArtifacts,
    expectedDocumentType,
    pdfPassword,
  } = options;

  try {
    const isImage = isImageFile(filePath);
    console.log(`[ScannedOCR Pipeline] File detected as ${isImage ? 'image' : 'PDF'}: ${filePath}`);
    console.log('[ScannedOCR Pipeline] PDF/image -> page PNG -> PaddleOCR -> financial extractors');

    const ocr = await runOcrPipeline(filePath, {
      jobId,
      savePageArtifacts: saveDebugArtifacts,
      pdfPassword,
    });

    const fullText = ocr.fullText;
    const pageCount = ocr.numPages;
    appendOcrQualityWarnings(fullText, warnings, isImage ? 'IMAGE' : 'PDF');

    if (pageCount === 0) {
      return { success: false, error: 'PDF has no pages or is encrypted.', warnings };
    }

    const { documentType, result, confidence } = extractFromImageOcr(
      fullText,
      expectedDocumentType
    );

    return {
      success: true,
      text: fullText,
      numPages: pageCount,
      documentType,
      result,
      confidence,
      warnings,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return {
      success: false,
      error: message,
      warnings,
    };
  }
}
