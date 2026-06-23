/**
 * Runtime config from env. All processing is local; no external APIs.
 */
import path from 'path';

function env(key: string, defaultValue?: string): string {
  const v = process.env[key] ?? defaultValue;
  if (v === undefined) throw new Error(`Missing env: ${key}`);
  return v;
}

const projectRoot = process.cwd();

export const config = {
  mysql: {
    host: env('MYSQL_HOST', 'localhost'),
    port: parseInt(env('MYSQL_PORT', '3306'), 10),
    user: env('MYSQL_USER', 'root'),
    password: env('MYSQL_PASSWORD', ''),
    database: env('MYSQL_DATABASE', 'scanned_ocr_statements'),
  },
  storage: {
    uploadDir: process.env.UPLOAD_DIR || path.join(projectRoot, 'data', 'uploads'),
    artifactsDir: process.env.ARTIFACTS_DIR || path.join(projectRoot, 'data', 'artifacts'),
    retentionDays: parseInt(process.env.RETENTION_DAYS || '90', 10),
  },
  debugArtifacts: process.env.DEBUG_ARTIFACTS === 'true',
} as const;
