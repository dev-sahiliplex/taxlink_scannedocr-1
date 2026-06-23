import fs from 'fs';
import path from 'path';

/** Load .env into process.env (only unset keys). Used by CLI scripts. */
export function loadDotEnv(): void {
  const envPath = path.join(process.cwd(), '.env');
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (process.env[key] === undefined) process.env[key] = val;
  }
}

/** Verbose extraction / normalization logs (set EXTRACT_DEBUG=1). */
export function isExtractDebug(): boolean {
  return process.env.EXTRACT_DEBUG === '1' || process.env.EXTRACT_DEBUG === 'true';
}
