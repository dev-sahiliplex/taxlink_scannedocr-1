/**
 * GET /api/jobs/[jobId] - Job status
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
    return NextResponse.json({
      jobId: job.id,
      documentId: job.document_id,
      status: job.status,
      startedAt: job.started_at ? new Date(job.started_at).toISOString() : null,
      finishedAt: job.finished_at ? new Date(job.finished_at).toISOString() : null,
      errorMessage: job.error_message ?? null,
    });
  } catch (err) {
    console.error(err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to get job' },
      { status: 500 }
    );
  }
}
