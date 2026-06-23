/**
 * POST /api/jobs - Start/queue processing for a document.
 * Body: { documentId: string, documentType?: 'bank_statement' | 'credit_card', pdfPassword?: string }
 */
import { NextRequest, NextResponse } from 'next/server';
import * as db from '@/lib/db';
import { processJob } from '@/lib/worker';

export async function POST(request: NextRequest){
  try {
    const body = await request.json().catch(() => ({}));
    const documentId = body.documentId as string | undefined;
    const expectedDocumentType = body.documentType as 'bank_statement' | 'credit_card' | undefined;
    
    if (!documentId) {
      return NextResponse.json(
        { error: 'Missing documentId in body' },
        { status: 400 }
      );
    }
    const doc = await db.getDocument(documentId);
    if (!doc) {
      return NextResponse.json({ error: 'Document not found' }, { status: 404 });
    }
    
    if(
      body.documentType &&
      body.documentType !== 'bank_statement' &&
      body.documentType !== 'credit_card'
    ) {
      return NextResponse.json(
        { error: 'ScannedOCR supports only bank_statement and credit_card document types.' },
        { status: 400 }
      );
    }

    if (expectedDocumentType) {
      console.log(`Validating scanned document ${documentId} as type ${expectedDocumentType}`);
      const fileName = doc.file_name.toLowerCase();
      const fileExtension = fileName.substring(fileName.lastIndexOf('.'));

      if (fileExtension !== '.pdf') {
        return NextResponse.json(
          { error: 'Scanned bank and credit card statements must be PDF files.' },
          { status: 400 }
        );
      }
    }
    
    // Store expected document type in job metadata if provided
    const jobId = await db.insertJob(documentId);
    
    // Process job with validation (pass pdfPassword if provided)
    const pdfPassword = body.pdfPassword as string | undefined;
    processJob(jobId, expectedDocumentType, pdfPassword).catch((err) => console.error('Job failed:', err));
    
    return NextResponse.json({
      jobId,
      documentId,
      status: 'queued',
      message: 'Processing started. Poll GET /api/jobs/[jobId] for status.',
    });
  } catch (err) {
    console.error(err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to queue job' },
      { status: 500 }
    );
  }
}
