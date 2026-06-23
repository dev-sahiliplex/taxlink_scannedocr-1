/**
 * Production-safe PaddleOCR / Python resolution.
 *
 * Resolution order:
 *   1. process.env.PADDLEOCR_PYTHON  (explicit path or command — required in Docker/production if not on PATH)
 *   2. "python"  on PATH
 *   3. "python3" on PATH
 *
 * No hardcoded OS paths. Works on Windows, Linux, macOS, Docker, AWS, Azure, VPS.
 */
import { execFile } from 'child_process';
import { promisify } from 'util';
import fs from 'fs/promises';
import path from 'path';

const execFileAsync = promisify(execFile);

/** paddlepaddle supports Python 3.8–3.12 only */
const SUPPORTED_PYTHON_RE = /^3\.(8|9|10|11|12)\b/;

const PATH_FALLBACKS = ['python', 'python3'] as const;

export class PaddleOcrError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PaddleOcrError';
  }
}

export type PaddleOcrValidation =
  | { ok: true; pythonExe: string; source: string; version: string }
  | { ok: false; error: string; hints: string[] };

let cachedPythonExe: string | null | undefined;

function looksLikePath(value: string): boolean {
  return (
    path.isAbsolute(value) ||
    value.includes('/') ||
    value.includes('\\') ||
    /\.exe$/i.test(value)
  );
}

async function fileIsExecutable(exe: string): Promise<boolean> {
  try {
    await fs.access(exe);
    return true;
  } catch {
    return false;
  }
}

async function getPythonVersion(exe: string): Promise<string | null> {
  try {
    const { stdout } = await execFileAsync(exe, ['--version'], {
      timeout: 10_000,
      encoding: 'utf8',
    });
    const m = stdout.match(/(\d+\.\d+\.\d+)/);
    return m ? m[1] : null;
  } catch {
    return null;
  }
}

async function resolveExecutableFromCommand(command: string): Promise<string | null> {
  try {
    const { stdout } = await execFileAsync(
      command,
      ['-c', 'import sys; print(sys.executable)'],
      { timeout: 15_000, encoding: 'utf8', windowsHide: true }
    );
    const exe = stdout.trim();
    return exe || null;
  } catch {
    return null;
  }
}

async function hasPaddleOcr(exe: string): Promise<boolean> {
  try {
    await execFileAsync(exe, ['-c', 'import paddleocr'], {
      timeout: 30_000,
      encoding: 'utf8',
      windowsHide: true,
    });
    return true;
  } catch {
    return false;
  }
}

type ProbeResult = { exe: string; source: string; version: string };

async function probeExecutable(exe: string, source: string): Promise<ProbeResult | null> {
  const version = await getPythonVersion(exe);
  if (!version) return null;
  if (!SUPPORTED_PYTHON_RE.test(version)) {
    console.warn(
      `[OCR] Skipping ${source} (${exe}): Python ${version} is unsupported (need 3.8–3.12)`
    );
    return null;
  }
  if (!(await hasPaddleOcr(exe))) {
    console.warn(`[OCR] Skipping ${source} (${exe}): paddleocr package not installed`);
    return null;
  }
  return { exe, source, version };
}

async function resolvePaddlePythonInternal(): Promise<ProbeResult> {
  const envValue = process.env.PADDLEOCR_PYTHON?.trim();

  if (envValue) {
    if (looksLikePath(envValue) && !(await fileIsExecutable(envValue))) {
      throw new PaddleOcrError(
        `PADDLEOCR_PYTHON is set to "${envValue}" but that file does not exist or is not accessible. ` +
          'Unset it to auto-detect python/python3 on PATH, or set it to a valid Python 3.8–3.12 executable.'
      );
    }

    let exe = envValue;
    if (!looksLikePath(envValue)) {
      const resolved = await resolveExecutableFromCommand(envValue);
      if (!resolved) {
        throw new PaddleOcrError(
          `PADDLEOCR_PYTHON is set to "${envValue}" but that command is not available on PATH.`
        );
      }
      exe = resolved;
    }

    const version = await getPythonVersion(exe);
    if (!version || !SUPPORTED_PYTHON_RE.test(version)) {
      throw new PaddleOcrError(
        `PADDLEOCR_PYTHON points to Python ${version ?? 'unknown'} at "${exe}". ` +
          'PaddleOCR requires Python 3.8–3.12 (paddlepaddle does not support 3.13+).'
      );
    }
    if (!(await hasPaddleOcr(exe))) {
      throw new PaddleOcrError(
        `PADDLEOCR_PYTHON is valid Python ${version} at "${exe}" but paddleocr is not installed. ` +
          'Run: python -m pip install -r requirements-ocr.txt'
      );
    }
    return { exe, source: 'PADDLEOCR_PYTHON', version };
  }

  const failures: string[] = [];

  for (const command of PATH_FALLBACKS) {
    const exe = await resolveExecutableFromCommand(command);
    if (!exe) {
      failures.push(`"${command}" not found on PATH`);
      continue;
    }
    const probed = await probeExecutable(exe, command);
    if (probed) return probed;
    const ver = await getPythonVersion(exe);
    failures.push(
      `"${command}" → ${exe}${ver ? ` (Python ${ver})` : ''} — not usable for PaddleOCR`
    );
  }

  throw new PaddleOcrError(buildResolutionErrorMessage(failures));
}

function buildResolutionErrorMessage(failures: string[]): string {
  const lines = [
    'PaddleOCR Python runtime not available for scanned bank/credit card statements.',
    '',
    'Tried:',
    ...failures.map((f) => `  • ${f}`),
    '',
    'Fix (choose one):',
    '  1. Install Python 3.8–3.12 and paddleocr: python -m pip install -r requirements-ocr.txt',
    '  2. Set PADDLEOCR_PYTHON to your Python executable (Docker/production):',
    '       PADDLEOCR_PYTHON=python3',
    '  3. Local Windows setup: npm run ocr:setup',
  ];
  return lines.join('\n');
}

/** Resolve Python executable for PaddleOCR (cached after first success). */
export async function resolvePaddlePython(): Promise<string> {
  if (cachedPythonExe) return cachedPythonExe;

  const result = await resolvePaddlePythonInternal();
  cachedPythonExe = result.exe;
  console.log(
    `[OCR] Using Python ${result.version} via ${result.source}: ${result.exe}`
  );
  return result.exe;
}

/** Non-throwing check for startup logs and health endpoints. */
export async function validatePaddleOcrSetup(): Promise<PaddleOcrValidation> {
  try {
    const result = await resolvePaddlePythonInternal();
    cachedPythonExe = result.exe;
    return {
      ok: true,
      pythonExe: result.exe,
      source: result.source,
      version: result.version,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      error: message,
      hints: [
        'Install Python 3.8–3.12 with: python -m pip install -r requirements-ocr.txt',
        'Or set PADDLEOCR_PYTHON=python3 in your environment / .env',
        'Digital PDFs (text layer) work without PaddleOCR; scanned/image PDFs require it.',
      ],
    };
  }
}

/** Call once at server startup — logs status, does not block the app. */
export async function logPaddleOcrStartupStatus(): Promise<void> {
  const status = await validatePaddleOcrSetup();
  if (status.ok) {
    console.log(
      `[OCR] Startup OK — Python ${status.version} (${status.source}): ${status.pythonExe}`
    );
  } else {
    console.warn('[OCR] Startup — PaddleOCR not ready (scanned PDFs/images will fail):');
    console.warn(status.error);
    for (const hint of status.hints) {
      console.warn(`[OCR]   → ${hint}`);
    }
  }
}

/** Clear cache after a failed OCR run (e.g. env changed). */
export function resetPaddlePythonCache(): void {
  cachedPythonExe = undefined;
}
