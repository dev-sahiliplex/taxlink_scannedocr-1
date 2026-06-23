/**
 * GET /api/artifacts/[jobId] - List debug artifacts for a job (optional).
 */
import { NextRequest, NextResponse } from 'next/server';
import { getPool } from '@/lib/db';

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ jobId: string }> }
) {
  try {
    const { jobId } = await params;
    const [rows] = await getPool().execute(
      'SELECT id, kind, file_path, page_number FROM artifacts WHERE job_id = ? ORDER BY page_number',
      [jobId]
    );
    const list = (rows as { id: number; kind: string; file_path: string; page_number: number | null }[]).map(
      (r) => ({
        id: r.id,
        kind: r.kind,
        filePath: r.file_path,
        pageNumber: r.page_number,
      })
    );
    return NextResponse.json({ jobId, artifacts: list });
  } catch (err) {
    console.error(err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to list artifacts' },
      { status: 500 }
    );
  }
}
