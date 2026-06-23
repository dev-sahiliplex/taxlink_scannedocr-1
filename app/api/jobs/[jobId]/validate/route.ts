/**
 * GET /api/jobs/[jobId]/validate - Check if result JSON passes schema validation
 */
import { NextRequest, NextResponse } from 'next/server';
import * as db from '@/lib/db';
import { extractionResultSchema } from '@/lib/schemas';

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
        { valid: false, error: 'Job not completed', status: job.status },
        { status: 409 }
      );
    }
    const result = await db.getResultByJobId(jobId);
    if (!result) {
      return NextResponse.json({ valid: false, error: 'Result not found' }, { status: 404 });
    }
    const parse = extractionResultSchema.safeParse(result.json_result);
    if (parse.success) {
      return NextResponse.json({ valid: true });
    }
    return NextResponse.json({
      valid: false,
      errors: parse.error.errors.map((e) => `${e.path.join('.')}: ${e.message}`),
    });
  } catch (err) {
    console.error(err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Validation failed' },
      { status: 500 }
    );
  }
}
