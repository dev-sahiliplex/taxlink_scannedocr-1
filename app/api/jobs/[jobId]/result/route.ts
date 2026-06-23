/**
 * GET /api/jobs/[jobId]/result - Fetch extraction result JSON
 */
import { NextRequest, NextResponse } from 'next/server';
import * as db from '@/lib/db';

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ jobId: string }> }
) {
  try {
    const { jobId } = await params;
    const job = await db.getJob(jobId);
    if (!job) {
      return NextResponse.json({ error: 'Job not found' }, { status: 404 });
    }
    if (job.status !== 'success') {
      return NextResponse.json(
        {
          error: 'Job not completed',
          status: job.status,
          message: job.status === 'running' || job.status === 'queued'
            ? 'Processing in progress. Poll GET /api/jobs/[jobId] until status is success or failed, then request result again.'
            : 'Job did not complete successfully.',
        },
        { status: 409 }
      );
    }
    const result = await db.getResultByJobId(jobId);
    if (!result) {
      return NextResponse.json({ error: 'Result not found' }, { status: 404 });
    }
    let doc = await db.getDocument(result.document_id);
    let pageCount = doc?.page_count ?? null;
    if (doc?.file_path && pageCount == null) {
      try {
        const { getPdfPageCount } = await import('@/lib/pdf');
        const count = await getPdfPageCount(doc.file_path);
        if (count > 0) {
          await db.updateDocumentPageCount(doc.id, count);
          pageCount = count;
        }
      } catch {
        // ignore PDF read errors
      }
    }
    return NextResponse.json({
      documentId: result.document_id,
      jobId: result.job_id,
      schemaVersion: result.schema_version,
      confidence: result.confidence,
      filePath: doc?.file_path ?? null,
      fileName: doc?.file_name ?? null,
      pageCount,
      result: result.json_result,
    });
  } catch (err) {
    console.error(err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to get result' },
      { status: 500 }
    );
  }
}
