#!/usr/bin/env tsx
/**
 * CLI: run full extraction pipeline (digital PDF or PaddleOCR for scans).
 *
 * Usage:
 *   npm run extract:pdf -- <file.pdf|file.png> [bank_statement|credit_card]
 */
import fs from 'fs';
import path from 'path';
import { loadDotEnv } from '../lib/env';
import { runPipeline } from '../lib/pipeline';

async function main(): Promise<void> {
  loadDotEnv();

  const filePath = process.argv[2];
  if (!filePath) {
    console.error('Usage: npm run extract:pdf -- <file.pdf|file.png> [bank_statement|credit_card]');
    process.exit(1);
  }

  const abs = path.resolve(filePath);
  if (!fs.existsSync(abs)) {
    console.error('File not found:', abs);
    process.exit(1);
  }

  const docType = process.argv[3] as 'bank_statement' | 'credit_card' | undefined;

  console.error('[extract-pdf] Processing:', abs);

  const pipeline = await runPipeline(abs, { expectedDocumentType: docType });

  if (!pipeline.success) {
    console.error('[extract-pdf] FAILED:', pipeline.error);
    process.exit(1);
  }

  console.log(
    JSON.stringify(
      {
        documentType: pipeline.documentType,
        confidence: pipeline.confidence,
        numPages: pipeline.numPages,
        warnings: pipeline.warnings,
        textLength: pipeline.text.length,
        result: pipeline.result,
      },
      null,
      2
    )
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
