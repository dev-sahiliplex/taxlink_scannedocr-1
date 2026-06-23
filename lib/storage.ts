import fs from 'fs/promises';
import path from 'path';
import { createHash } from 'crypto';
import { config } from './config';

export function ensureUploadDir(): string {
  const dir = path.isAbsolute(config.storage.uploadDir)
    ? config.storage.uploadDir
    : path.resolve(process.cwd(), config.storage.uploadDir);
  return dir;
}

export function ensureArtifactsDir(): string {
  const dir = path.isAbsolute(config.storage.artifactsDir)
    ? config.storage.artifactsDir
    : path.resolve(process.cwd(), config.storage.artifactsDir);
  return dir;
}

export async function ensureDirs(): Promise<void> {
  await fs.mkdir(ensureUploadDir(), { recursive: true });
  await fs.mkdir(ensureArtifactsDir(), { recursive: true });
}

export async function saveUpload(
  documentId: string,
  buffer: Buffer,
  originalName: string
): Promise<{ filePath: string; checksum: string }> {
  const uploadDir = ensureUploadDir();
  const artifactsDir = ensureArtifactsDir();

  try {
    await fs.mkdir(uploadDir, { recursive: true });
    await fs.mkdir(artifactsDir, { recursive: true });
  } catch (mkdirErr: any) {
    throw new Error(
      `STORAGE_ERROR: Cannot create upload directory at "${uploadDir}". ` +
      `Set UPLOAD_DIR and ARTIFACTS_DIR in your .env to a writable path on the server. ` +
      `(${mkdirErr.message})`
    );
  }

  const ext = path.extname(originalName) || '.pdf';
  const subDir = path.join(uploadDir, documentId);
  await fs.mkdir(subDir, { recursive: true });
  const filePath = path.join(subDir, `document${ext}`);
  await fs.writeFile(filePath, buffer);
  const checksum = createHash('sha256').update(buffer).digest('hex');
  return { filePath, checksum };
}

export async function readFileAsBuffer(filePath: string): Promise<Buffer> {
  return fs.readFile(filePath);
}

export async function writeArtifact(
  jobId: string,
  kind: string,
  pageNumber: number | null,
  content: Buffer,
  ext: string
): Promise<string> {
  await ensureDirs();
  const base = ensureArtifactsDir();
  const sub = path.join(base, jobId);
  await fs.mkdir(sub, { recursive: true });
  const name =
    kind === 'ocr_text'
      ? `page_${pageNumber ?? 'all'}.txt`
      : kind === 'page_image'
        ? `page_${pageNumber ?? 0}.png`
        : `page_${pageNumber ?? 0}.${ext}`;
  const filePath = path.join(sub, name);
  await fs.writeFile(filePath, content);
  return filePath;
}
