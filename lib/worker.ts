/**
 * Process a single job: run pipeline, persist result to MySQL.
 */
import './polyfills';
import * as db from './db';
import { runPipeline } from './pipeline';
import { extractionResultSchema, SCHEMA_VERSION } from './schemas';

export async function processJob(jobId: string, expectedDocumentType?: 'bank_statement' | 'credit_card', pdfPassword?: string): Promise<void> {
  const job = await db.getJob(jobId);
  if (!job) throw new Error('Job not found');
  if (job.status !== 'queued') return;

  const doc = await db.getDocument(job.document_id);
  if (!doc) throw new Error('Document not found');

  await db.setJobRunning(jobId);
  await db.setDocumentStatus(doc.id, 'processing');

  try {
    const outcome = await runPipeline(doc.file_path,{
      jobId,
      saveDebugArtifacts: true,
      expectedDocumentType,
      pdfPassword,
    });

    if (!outcome.success) {
      await db.setJobFailed(jobId, outcome.error);
      await db.setDocumentStatus(doc.id, 'failed');
      return;
    }

    const parse = extractionResultSchema.safeParse(outcome.result);
    if (!parse.success) {
      await db.setJobFailed(jobId, `Validation failed: ${parse.error.message}`);
      await db.setDocumentStatus(doc.id, 'failed');
      return;
    }

    await db.insertResult(
      doc.id,
      jobId,
      parse.data,
      SCHEMA_VERSION,
      outcome.confidence
    );
    await db.setJobSuccess(jobId);
    await db.setDocumentStatus(doc.id, 'completed', outcome.numPages);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await db.setJobFailed(jobId, message);
    await db.setDocumentStatus(doc.id, 'failed');
  }
}
