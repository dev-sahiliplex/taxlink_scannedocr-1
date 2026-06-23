/**
 * Shared token-level helpers for bank and credit-card extractors.
 * Both digital PDF text and OCR fullText use the same token rules.
 * OCR page layout is normalized to line-per-row via normalizeStatementText()
 * before any format-specific extractor runs.
 */
export const MONTHS: Record<string, string> = {
  jan: '01', january: '01',
  feb: '02', february: '02',
  mar: '03', march: '03',
  apr: '04', april: '04',
  may: '05',
  jun: '06', june: '06',
  jul: '07', july: '07',
  aug: '08', august: '08',
  sep: '09', september: '09',
  oct: '10', october: '10',
  nov: '11', november: '11',
  dec: '12', december: '12',
};

export const MAX_REASONABLE_AMOUNT = 99_999_999.99;
export const MIN_REAL_AMOUNT = 0.5;

export const DATE_DD_MON_RE = /(\d{1,2})[-/]([A-Za-z]{3})[-/](\d{2,4})\b/;
export const DATE_NUM_RE = /\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4}|\d{4}[\/\-]\d{1,2}[\/\-]\d{1,2}/g;
export const AMOUNT_LIKE_RE = /(\d+(?:\.\d{1,2})?)/g;
export const AMOUNT_TOKEN_RE = /(?:\d{1,3}(?:,\d{2})*,\d{3}|\d+)\.\d{2}/g;

/** DD-MM-YYYY, DD/MM/YYYY, DD-Mon-YYYY, YYYY-MM-DD at line start */
export const BANK_DATE_START_RE =
  /^(\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4}|\d{1,2}-\w{3}-\d{4}|\d{2}\/\d{2}\/\d{2})\b/;

/** DD/MM/YYYY at line start (credit card) */
export const CC_DATE_START_RE = /^(\d{1,2}\/\d{1,2}\/\d{4})\b/;

export const SOLO_AMOUNT_LINE_RE = /^([\d,]+(?:\s*\.\s*\d{2})?)\s*$/;
export const TWO_AMOUNT_LINE_RE = /^([\d,]+(?:\s*\.\s*\d{2})?)\s+([\d,]+(?:\s*\.\s*\d{2})?)\s*$/;

export type LineKind = 'DATE' | 'SOLO_AMOUNT' | 'TWO_AMOUNT' | 'NARRATION' | 'SKIP' | 'UNKNOWN';

export function normalizeDate(s: string | undefined): string | undefined {
  if (!s || !s.trim()) return undefined;
  const raw = s.trim();

  const monDD = raw.match(/([A-Za-z]{3,9})[\s,]+(\d{1,2})[\s,]+(\d{2,4})/);
  if (monDD) {
    const [, mon, d, y] = monDD;
    const monthLower = mon.toLowerCase();
    const m = MONTHS[monthLower] || MONTHS[monthLower.slice(0, 3)];
    if (m) {
      const year = y.length === 2 ? (parseInt(y, 10) >= 50 ? `19${y}` : `20${y}`) : y;
      return `${year}-${m}-${d.padStart(2, '0')}`;
    }
  }

  const ddMon = raw.match(/(\d{1,2})[\s\-\/]([A-Za-z]{3,9})[\s\-\/](\d{2,4})/);
  if (ddMon) {
    const [, d, mon, y] = ddMon;
    const monthLower = mon.toLowerCase();
    const m = MONTHS[monthLower] || MONTHS[monthLower.slice(0, 3)];
    if (!m) return undefined;
    const year = y.length === 2 ? (parseInt(y, 10) >= 50 ? `19${y}` : `20${y}`) : y;
    return `${year}-${m}-${d.padStart(2, '0')}`;
  }

  const parts = raw.split(/[\/\-\s\.,]/).map((p) => p.trim()).filter(Boolean);
  if (parts.length !== 3) return undefined;
  const [a, b, c] = parts;

  const bLower = b.toLowerCase();
  const monthNum = MONTHS[bLower] || MONTHS[bLower.slice(0, 3)];
  if (monthNum) {
    if (c.length === 4) return `${c}-${monthNum}-${a.padStart(2, '0')}`;
    if (a.length === 4) return `${a}-${monthNum}-${c.padStart(2, '0')}`;
  }

  if (a.length === 4) return `${a}-${b.padStart(2, '0')}-${c.padStart(2, '0')}`;
  if (c.length === 4) return `${c}-${b.padStart(2, '0')}-${a.padStart(2, '0')}`;
  if (c.length === 2) {
    const y = parseInt(c, 10) >= 50 ? `19${c}` : `20${c}`;
    return `${y}-${b.padStart(2, '0')}-${a.padStart(2, '0')}`;
  }
  return undefined;
}

export function tokenizeLines(fullText: string): string[] {
  return fullText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
}

export function parseMoney(raw: string): number | undefined {
  const normalized = raw.replace(/\s+/g, '').replace(/,/g, '');
  const n = parseFloat(normalized);
  return Number.isNaN(n) ? undefined : n;
}

export function isLikelyDateOrTimeFragment(n: number): boolean {
  if (n !== Math.floor(n)) return false;
  if (n >= 2020 && n <= 2030) return true;
  if (n >= 1 && n <= 31) return true;
  if (n >= 0 && n <= 23) return true;
  if (n >= 0 && n <= 59) return true;
  return false;
}

export function isRealCurrencyAmount(n: number): boolean {
  if (Number.isNaN(n) || n < 0) return false;
  if (isLikelyDateOrTimeFragment(n)) return false;
  if (n > 0 && n < MIN_REAL_AMOUNT) return false;
  return true;
}

export function classifyLine(line: string): LineKind {
  const t = line.trim();
  if (!t) return 'SKIP';
  if (BANK_DATE_START_RE.test(t)) return 'DATE';
  if (TWO_AMOUNT_LINE_RE.test(t)) return 'TWO_AMOUNT';
  if (SOLO_AMOUNT_LINE_RE.test(t)) return 'SOLO_AMOUNT';
  return 'NARRATION';
}

export function splitLeadingDate(line: string): { date: string | undefined; rest: string } {
  const trimmed = line.trim();
  let dateStr: string | undefined;
  let rest = trimmed;
  const ddMon = trimmed.match(DATE_DD_MON_RE);
  if (ddMon && ddMon.index === 0) {
    dateStr = ddMon[0];
    rest = trimmed.slice(dateStr.length).trim();
    return { date: normalizeDate(dateStr), rest };
  }
  const numDate = trimmed.match(/^(\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4})/);
  if (numDate) {
    dateStr = numDate[1];
    rest = trimmed.slice(dateStr.length).trim();
    return { date: normalizeDate(dateStr), rest };
  }
  const numDate2 = trimmed.match(/^(\d{4}[\/\-]\d{1,2}[\/\-]\d{1,2})/);
  if (numDate2) {
    dateStr = numDate2[1];
    rest = trimmed.slice(dateStr.length).trim();
    return { date: normalizeDate(dateStr), rest };
  }
  const monDate = trimmed.match(/^(\d{2}-\w{3}-\d{4})\b/);
  if (monDate) {
    dateStr = monDate[1];
    rest = trimmed.slice(dateStr.length).trim();
    return { date: normalizeDate(dateStr), rest };
  }
  return { date: undefined, rest };
}

/** Strip up to 2 trailing currency amounts from a string; return narration + amounts. */
export function extractTrailingAmounts(s: string): {
  narration: string;
  amounts: number[];
} {
  let rest = s.trim();
  const vals: number[] = [];
  for (let p = 0; p < 2; p++) {
    const m = rest.match(/\s+([\d,]+(?:\s*\.\s*\d{2})?)\s*$/);
    if (!m) break;
    const parsed = parseMoney(m[1]);
    if (parsed == null) break;
    vals.unshift(parsed);
    rest = rest.slice(0, rest.length - m[0].length);
  }
  return { narration: rest.trim(), amounts: vals };
}

/** Merge wrapped OCR lines into one logical row buffer. */
export function mergeRowBuffer(buffer: string, line: string): string {
  return `${buffer} ${line}`.replace(/\s+/g, ' ').trim();
}

export type PendingBankTransaction = {
  date: string;
  narrationParts: string[];
  txAmount: number | null;
  balance: number | null;
};

export function createPendingBankTx(date: string): PendingBankTransaction {
  return { date, narrationParts: [], txAmount: null, balance: null };
}

/**
 * Scan lines from startIndex until the next date or limit.
 * Handles single-line digital rows and vertically-stacked OCR rows.
 */
export function collectTransactionBlock(
  lines: string[],
  startIndex: number,
  options?: {
    dateLine: string;
    maxLines?: number;
    isSkipLine?: (line: string) => boolean;
    isNextTransaction?: (line: string) => boolean;
  }
): { block: string[]; nextIndex: number } {
  const block: string[] = [options?.dateLine ?? lines[startIndex]];
  const max = options?.maxLines ?? 12;
  let i = startIndex + 1;

  while (i < lines.length && block.length < max) {
    const line = lines[i];
    if (options?.isSkipLine?.(line)) {
      i++;
      continue;
    }
    if (options?.isNextTransaction?.(line)) break;
    if (i > startIndex && BANK_DATE_START_RE.test(line) && !TWO_AMOUNT_LINE_RE.test(line) && !SOLO_AMOUNT_LINE_RE.test(line)) {
      const solo = line.match(BANK_DATE_START_RE);
      if (solo && line.trim().length <= solo[0].length + 2) break;
      if (BANK_DATE_START_RE.test(line) && classifyLine(line) === 'DATE') break;
    }
    block.push(line);
    i++;
  }

  return { block, nextIndex: i };
}

/** Infer debit/credit from balance delta when direction is ambiguous. */
export function classifyByBalanceDelta(
  txAmount: number,
  balance: number,
  prevBalance: number | null | undefined
): { withdrawal_dr: number | null; deposit_cr: number | null } {
  if (prevBalance != null) {
    const diff = balance - prevBalance;
    if (Math.abs(diff - txAmount) <= 0.02) return { withdrawal_dr: null, deposit_cr: txAmount };
    if (Math.abs(diff + txAmount) <= 0.02) return { withdrawal_dr: txAmount, deposit_cr: null };
    if (diff >= 0) return { withdrawal_dr: null, deposit_cr: txAmount };
    return { withdrawal_dr: txAmount, deposit_cr: null };
  }
  return { withdrawal_dr: null, deposit_cr: txAmount };
}

/** Parse a merged row buffer for credit-card DD/MM/YYYY transactions. */
export function parseCreditCardRowBuffer(
  buffer: string,
  patterns: {
    twoAmount: RegExp;
    oneAmount: RegExp;
  }
): { date: string; description: string; amount: number; dr_cr: 'CR' | 'DR' } | null {
  const m2 = buffer.match(patterns.twoAmount);
  if (m2) {
    const date = normalizeDate(m2[1]);
    if (!date) return null;
    return {
      date,
      description: m2[2].trim(),
      amount: parseMoney(m2[4]) ?? parseMoney(m2[3]) ?? 0,
      dr_cr: m2[5].toUpperCase() as 'CR' | 'DR',
    };
  }
  const m1 = buffer.match(patterns.oneAmount);
  if (m1) {
    const date = normalizeDate(m1[1]);
    if (!date) return null;
    return {
      date,
      description: m1[2].trim(),
      amount: parseMoney(m1[3]) ?? 0,
      dr_cr: m1[4].toUpperCase() as 'CR' | 'DR',
    };
  }
  return null;
}

/** Reassemble single-column OCR lines into multi-column table rows when possible. */
export function reassembleOcrTableRows(rows: string[][]): string[][] {
  if (rows.length === 0) return rows;
  const multiCol = rows.filter((r) => r.length >= 3).length;
  if (multiCol >= Math.max(3, rows.length * 0.2)) return rows;

  const lines = rows.map((r) => r.join(' ').trim()).filter(Boolean);
  const reassembled: string[][] = [];
  let buffer = '';

  for (const line of lines) {
    const { date, rest } = splitLeadingDate(line);
    if (date) {
      if (buffer) {
        reassembled.push(buffer.split(/\s{2,}|\t/).map((c) => c.trim()).filter(Boolean));
        buffer = '';
      }
      buffer = line;
      const { amounts } = extractTrailingAmounts(rest);
      if (amounts.length >= 2) {
        reassembled.push(line.split(/\s{2,}|\t/).map((c) => c.trim()).filter(Boolean).length >= 3
          ? line.split(/\s{2,}|\t/).map((c) => c.trim()).filter(Boolean)
          : [date, rest.replace(/\s+[\d,]+(?:\.\d{2})?\s+[\d,]+(?:\.\d{2})?\s*$/, '').trim(), ...amounts.map(String)]);
        buffer = '';
      }
    } else if (buffer) {
      buffer = mergeRowBuffer(buffer, line);
      const { amounts } = extractTrailingAmounts(buffer.replace(/^\S+\s+/, ''));
      if (amounts.length >= 2 || TWO_AMOUNT_LINE_RE.test(line) || SOLO_AMOUNT_LINE_RE.test(line)) {
        const cols = buffer.includes('\t')
          ? buffer.split('\t')
          : buffer.split(/\s{2,}/);
        if (cols.length >= 3) {
          reassembled.push(cols.map((c) => c.trim()).filter(Boolean));
        } else {
          const lead = splitLeadingDate(buffer);
          if (lead.date) {
            const { narration, amounts: amts } = extractTrailingAmounts(lead.rest);
            reassembled.push([
              lead.date,
              narration,
              ...(amts.length >= 2 ? [String(amts[0]), String(amts[1])] : amts.map(String)),
            ].filter(Boolean));
          }
        }
        buffer = '';
      }
    }
  }
  if (buffer) {
    const cols = buffer.split(/\s{2,}|\t/).map((c) => c.trim()).filter(Boolean);
    if (cols.length >= 3) reassembled.push(cols);
  }

  return reassembled.length > 0 ? reassembled : rows;
}
