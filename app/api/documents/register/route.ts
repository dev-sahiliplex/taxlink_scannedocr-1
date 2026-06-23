/**
 * POST /api/documents/register
 * Register a document. Body: multipart (file) when user selects file in UI, or JSON { filePath } for local path.
 */
import { NextRequest, NextResponse } from 'next/server';
import { nanoid } from 'nanoid';
import fs from 'fs/promises';
import path from 'path';
import * as db from '@/lib/db';
import { saveUpload } from '@/lib/storage';

export async function POST(request: NextRequest) {
  try {
    const contentType = request.headers.get('content-type') ?? '';
    let documentId: string;
    let filePath: string;
    let fileName: string;
    let checksum: string | null = null;
    let pageCount: number | null = null;
    let fileExtension: string = '';

    if (contentType.includes('multipart/form-data')) {
      const formData = await request.formData();
      const file = formData.get('file') as File | null;
      if (!file) {
        return NextResponse.json(
          { error: 'Missing file in form.' },
          { status: 400 }
        );
      }
      
      // Extract file extension
      fileName = file.name;
      fileExtension = fileName.substring(fileName.lastIndexOf('.')).toLowerCase();
      
      documentId = nanoid();
      const buffer = Buffer.from(await file.arrayBuffer());
      const result = await saveUpload(documentId, buffer, file.name);
      filePath = result.filePath;
      checksum = result.checksum;
    } else if (contentType.includes('application/json')) {
      const body = await request.json().catch(() => ({}));
      const p = (body.filePath as string)?.trim();
      const name = (body.fileName as string)?.trim() || path.basename(p || '') || 'document.pdf';
      if (!p) {
        return NextResponse.json(
          { error: 'Missing filePath. Send JSON: { "filePath": "C:\\\\path\\\\to\\\\file.pdf" }' },
          { status: 400 }
        );
      }
      try {
        await fs.access(p, fs.constants.R_OK);
      } catch {
        return NextResponse.json(
          { error: 'File not found or not readable at that path.' },
          { status: 400 }
        );
      }
      
      // Extract file extension
      fileName = name;
      fileExtension = fileName.substring(fileName.lastIndexOf('.')).toLowerCase();
      
      documentId = nanoid();
      filePath = p;
    } else {
      return NextResponse.json(
        { error: 'Use multipart/form-data (file) or application/json (filePath).' },
        { status: 400 }
      );
    }

    // Store document with file extension for later validation
    await db.insertDocument(documentId, filePath, fileName, checksum, pageCount);
    return NextResponse.json({
      documentId,
      filePath,
      fileName,
      fileExtension,
      message: 'Document registered. Call POST /api/jobs to start processing.',
    });
  } catch (err) {
    console.error(err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Registration failed' },
      { status: 500 }
    );
  }
}
