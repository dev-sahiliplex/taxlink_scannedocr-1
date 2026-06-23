import mysql from 'mysql2/promise';
import { config } from './config';

let pool: mysql.Pool | null = null;

export function getPool(): mysql.Pool {
  if (!pool) {
    pool = mysql.createPool({
      host: config.mysql.host,
      port: config.mysql.port,
      user: config.mysql.user,
      password: config.mysql.password,
      database: config.mysql.database,
      waitForConnections: true,
      connectionLimit: 50, // Increased from 10 to 50
      queueLimit: 0,
      enableKeepAlive: true,
      keepAliveInitialDelay: 0,
    });
  }
  return pool;
}

export type DocumentRow = {
  id: string;
  file_name: string;
  file_path: string;
  file_checksum: string | null;
  page_count: number | null;
  status: string;
  created_at: Date;
  updated_at: Date;
};

export type JobRow = {
  id: string;
  document_id: string;
  status: string;
  started_at: Date | null;
  finished_at: Date | null;
  error_message: string | null;
  created_at: Date;
  updated_at: Date;
};

export type ResultRow = {
  id: number;
  document_id: string;
  job_id: string;
  schema_version: string;
  json_result: unknown;
  confidence: number | null;
  created_at: Date;
};

export async function insertDocument(
  id: string,
  filePath: string,
  fileName: string,
  checksum: string | null,
  pageCount: number | null
): Promise<void> {
  const pool = getPool();
  await pool.execute(
    `INSERT INTO documents (id, file_name, file_path, file_checksum, page_count, status)
     VALUES (?, ?, ?, ?, ?, 'pending')`,
    [id, fileName, filePath, checksum, pageCount]
  );
}

export async function getDocument(id: string): Promise<DocumentRow | null> {
  const [rows] = await getPool().execute<mysql.RowDataPacket[]>(
    'SELECT * FROM documents WHERE id = ?',
    [id]
  );
  return (rows[0] as DocumentRow) ?? null;
}

export async function updateDocumentPageCount(id: string, pageCount: number): Promise<void> {
  await getPool().execute(
    'UPDATE documents SET page_count = ?, updated_at = NOW() WHERE id = ?',
    [pageCount, id]
  );
}

export async function setDocumentStatus(
  id: string,
  status: DocumentRow['status'],
  pageCount?: number
): Promise<void> {
  if (pageCount != null) {
    await getPool().execute(
      'UPDATE documents SET status = ?, page_count = ?, updated_at = NOW() WHERE id = ?',
      [status, pageCount, id]
    );
  } else {
    await getPool().execute(
      'UPDATE documents SET status = ?, updated_at = NOW() WHERE id = ?',
      [status, id]
    );
  }
}

export async function insertJob(documentId: string): Promise<string> {
  const { nanoid } = await import('nanoid');
  const jobId = nanoid();
  await getPool().execute(
    `INSERT INTO jobs (id, document_id, status) VALUES (?, ?, 'queued')`,
    [jobId, documentId]
  );
  return jobId;
}

export async function getJob(id: string): Promise<JobRow | null> {
  const [rows] = await getPool().execute<mysql.RowDataPacket[]>(
    'SELECT * FROM jobs WHERE id = ?',
    [id]
  );
  return (rows[0] as JobRow) ?? null;
}

export async function setJobRunning(id: string): Promise<void> {
  await getPool().execute(
    "UPDATE jobs SET status = 'running', started_at = NOW(), updated_at = NOW() WHERE id = ?",
    [id]
  );
}

export async function setJobSuccess(id: string): Promise<void> {
  await getPool().execute(
    "UPDATE jobs SET status = 'success', finished_at = NOW(), error_message = NULL, updated_at = NOW() WHERE id = ?",
    [id]
  );
}

export async function setJobFailed(id: string, errorMessage: string): Promise<void> {
  await getPool().execute(
    "UPDATE jobs SET status = 'failed', finished_at = NOW(), error_message = ?, updated_at = NOW() WHERE id = ?",
    [errorMessage, id]
  );
}

/**
 * Custom JSON replacer that converts undefined balance fields to null
 * This ensures credit card transactions show "balance": null instead of omitting the field
 */
function bankResultReplacer(key: string, value: any): any {
  // For balance field in transactions, convert undefined to null
  if (key === 'balance' && value === undefined) {
    return null;
  }
  return value;
}

export async function insertResult(
  documentId: string,
  jobId: string,
  jsonResult: unknown,
  schemaVersion: string,
  confidence: number | null
): Promise<void> {
  await getPool().execute(
    `INSERT INTO results (document_id, job_id, schema_version, json_result, confidence)
     VALUES (?, ?, ?, ?, ?)`,
    [documentId, jobId, schemaVersion, JSON.stringify(jsonResult, bankResultReplacer), confidence]
  );
}

export async function getResultByJobId(jobId: string): Promise<ResultRow | null> {
  const [rows] = await getPool().execute<mysql.RowDataPacket[]>(
    'SELECT * FROM results WHERE job_id = ?',
    [jobId]
  );
  const row = rows[0];
  if (!row) return null;
  return {
    ...row,
    json_result: typeof row.json_result === 'string' ? JSON.parse(row.json_result) : row.json_result,
  } as ResultRow;
}

export async function insertArtifact(
  jobId: string,
  kind: 'ocr_text' | 'debug_image' | 'page_image',
  filePath: string,
  pageNumber: number | null
): Promise<void> {
  await getPool().execute(
    `INSERT INTO artifacts (job_id, kind, file_path, page_number) VALUES (?, ?, ?, ?)`,
    [jobId, kind, filePath, pageNumber]
  );
}
