/**
 * Unified statement text normalization for PaddleOCR vs digital PDF.
 *
 * PaddleOCR often merges each page into one long line; digital PDFs have one row per line.
 * All bank/CC extractors expect line-oriented text — this module converts OCR layout
 * into the same shape before any format-specific parser runs.
 *
 * One universal row splitter covers every bank/CC format (no per-bank split functions).
 */

import { isExtractDebug } from '../env';

/**
 * Normalize character-spaced PDF text (ICICI and similar font encoding).
 * "P a g e  1  o f  3 4" → "Page 1 of 34"
 */
export function normalizeCharSpacedText(text: string): string {
  const lines = text.split(/\r?\n/);
  const sampleLines = lines.filter((l) => l.trim().length > 5).slice(0, 30);

  let charSpacedCount = 0;
  for (const line of sampleLines) {
    const tokens = line.trim().split(/\s+/).filter(Boolean);
    if (tokens.length < 4) continue;
    const singleChar = tokens.filter((t) => t.length === 1).length;
    if (singleChar / tokens.length > 0.55) charSpacedCount++;
  }

  if (charSpacedCount < Math.max(3, sampleLines.length * 0.35)) return text;

  if (isExtractDebug()) {
    console.log('[Normalize] Character-spaced PDF text → collapsing');
  }

  return lines
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed) return '';
      const tokens = trimmed.split(/\s+/).filter(Boolean);
      if (tokens.length < 2) return trimmed;
      const singleChar = tokens.filter((t) => t.length === 1).length;
      if (singleChar / tokens.length < 0.5) return trimmed;
      const groups = trimmed.split(/  +/);
      return groups
        .map((group) => {
          const parts = group.split(' ').filter(Boolean);
          if (parts.length < 2) return group.trim();
          const short = parts.filter((p) => p.length <= 2).length;
          if (short / parts.length >= 0.5) return parts.join('');
          return group.trim();
        })
        .join(' ');
    })
    .join('\n');
}

const PAGE_FOOTER_RE =
  /\b(this is a computer-generated statement|statement is generated|page\s+no\s*\.?\s*:|page\s+\d+\s+of\s+\d+|does not require signature|maintained in the bank|\(through bob world|hdfc bank limited|contents of this statement|generated on)\b/i;

/** Table header tails — data begins immediately after these markers. */
const TABLE_DATA_START_PATTERNS: RegExp[] = [
  /serial\s+transaction[\s\S]*?date\s+number\s+/i,
  /serial\s+no\.?\s+txn\s+date[\s\S]*?balance\s+/i,
  /s\.?\s*no\.?\s+date[\s\S]*?balance\s+/i,
  /txn[\s\S]*?debit[\s\S]*?credit[\s\S]*?balance[\s\S]*?date[\s\S]*?(?:no\.?\/?cheque[\s\S]*?code\s+no\.?|code\s+no\.?)\s+/i,
  /date\s+narration[\s\S]*?closing\s+balance\s+/i,
  /date\s+narration[\s\S]*?withdrawal[\s\S]*?(?:deposit|balance)\s+/i,
  /statement\s+of\s+account[\s\S]*?date\s+narration[\s\S]*?(?:withdrawal|deposit|balance)/i,
  /txn\.?\s*date[\s\S]*?(?:debit|credit|withdrawal)[\s\S]*?balance\s+/i,
  /transaction\s+date[\s\S]*?(?:debit|withdrawal)[\s\S]*?balance\s+/i,
  /value\s+dt[\s\S]*?withdrawal[\s\S]*?balance\s+/i,
  /particulars[\s\S]*?(?:withdrawals|debit)[\s\S]*?balance\s+/i,
  /post\s+date[\s\S]*?(?:amount|debit|credit)[\s\S]*?balance\s+/i,
  /trans\s+date[\s\S]*?(?:debit|credit|amount)\s+/i,
  /domestic\s+transactions[\s\S]*?(?:date|trans\s+date)/i,
  /transaction\s+summary[\s\S]*?(?:date|trans)/i,
  /date[\s\S]*?description[\s\S]*?(?:amount|debit|credit)\s+/i,
  /date[\s\S]*?transaction\s+details[\s\S]*?(?:withdrawal|debit|amount)/i,
];

/** Fix common PaddleOCR amount typos (Indian grouping). */
function fixOcrAmountTypos(text: string): string {
  return text
    .replace(/(\d{1,4})\.(\d{3})\.(\d{2})\b/g, '$1,$2.$3')
    .replace(/(\d)\.(\d{2})\.(\d{3})\.(\d{2})\b/g, '$1,$2,$3.$4');
}

function trimPageFooter(text: string): string {
  const m = text.search(PAGE_FOOTER_RE);
  return m >= 0 ? text.slice(0, m).trim() : text.trim();
}

function findTableDataStart(page: string): { index: number; length: number } | null {
  for (const re of TABLE_DATA_START_PATTERNS) {
    const m = page.match(re);
    if (m && m.index != null) {
      return { index: m.index, length: m[0].length };
    }
  }
  return null;
}

/** Row has a monetary value — standard (.XX) or OCR-truncated Indian grouping (950,00). */
function rowHasAmount(row: string): boolean {
  return /[\d,]+\.\d{2}/.test(row) || /\d{1,3}(?:,\d{2}){1,3}\b/.test(row);
}

function isStatementPeriodContext(before: string, matchText: string): boolean {
  const ctx = (before + matchText).slice(-80);
  return (
    /(?:from|to|open\s+date|period)\s*[:.]?\s*$/i.test(before.slice(-24)) ||
    /(?:from|to)\s*:\s*\d{2}[-\/]\d{2}[-\/]\d{2,4}\s+to/i.test(ctx)
  );
}

/** Collect every plausible transaction-row start index in an OCR chunk. */
function collectUniversalRowStarts(chunk: string): Set<number> {
  const starts = new Set<number>();
  let m: RegExpExecArray | null;

  const serialDateRe = /\b(\d{1,4})\s+(\d{2}-\d{2}-\d{4})\s+(\d{2}-\d{2}-\d{4})\b/g;
  while ((m = serialDateRe.exec(chunk)) !== null) {
    const serial = parseInt(m[1], 10);
    if (serial > 9999 || Number.isNaN(serial)) continue;
    const before = chunk.slice(Math.max(0, m.index - 48), m.index);
    if (isStatementPeriodContext(before, m[0])) continue;
    if (!rowHasAmount(chunk.slice(m.index, m.index + 220))) continue;
    starts.add(m.index);
  }

  const monthPairRe =
    /(\d{1,2}\s+[A-Za-z]{3}\s+\d{1,2}\s+[A-Za-z]{3})\s*(?:BY\s*TRANSFER|TO\s*(?:TRANSFER|RTGS|NEFT)|BY\s*CASH|UPI|NEFT|IMPS|ACHDR|MBK|ATM|CLEARING|Charges|SMS|REVERSAL|LEDGER|TRTR|ATM\/|\d{3,5}\s+[\d,])/gi;
  while ((m = monthPairRe.exec(chunk)) !== null) {
    starts.add(m.index);
  }

  const slashDateRe = /(?:^|\s)(\d{2}\/\d{2}\/\d{2,4})\s+/g;
  while ((m = slashDateRe.exec(chunk)) !== null) {
    const start = m.index + m[0].indexOf(m[1]);
    const before = chunk.slice(Math.max(0, start - 32), start);
    if (/from\s*:|to\s*:|open\s+date\s*:|a\/c\s+open/i.test(before)) continue;
    if (m[1].length > 8 && /\/20\d{2}$/.test(m[1]) && /open|from|to/i.test(before)) continue;
    const slice = chunk.slice(start, start + 180);
    if (
      !rowHasAmount(slice) &&
      !/^(?:UPI|NEFT|IMPS|CU\d|RTGS|CHQ|ATM|CLG|REV|MB)/i.test(slice.slice(m[1].length))
    ) {
      continue;
    }
    starts.add(start);
  }

  const pairedNumDateRe =
    /\b(\d{2}[-\/]\d{2}[-\/]\d{4})\s+(\d{2}[-\/]\d{2}[-\/]\d{4})\s+(?!Opening)/gi;
  while ((m = pairedNumDateRe.exec(chunk)) !== null) {
    const before = chunk.slice(Math.max(0, m.index - 40), m.index);
    if (isStatementPeriodContext(before, m[0])) continue;
    if (!rowHasAmount(chunk.slice(m.index, m.index + 200))) continue;
    starts.add(m.index);
  }

  const ccDateRe = /(?:^|\s)(\d{1,2}\s+[A-Za-z]{3}\s+'?\d{2})\s+(?=[A-Za-z0-9*])/gi;
  while ((m = ccDateRe.exec(chunk)) !== null) {
    const start = m.index + (m[0].length - m[1].length - (m[0].startsWith(' ') ? 1 : 0));
    if (rowHasAmount(chunk.slice(start, start + 160))) starts.add(start);
  }

  const ccSlashRe = /(?:^|\s)(\d{1,2}\/\d{1,2}\/\d{4})\s+(?=[A-Za-z*])/g;
  while ((m = ccSlashRe.exec(chunk)) !== null) {
    const start = m.index + (m[0].startsWith(' ') ? 1 : 0);
    if (rowHasAmount(chunk.slice(start, start + 160))) starts.add(start);
  }

  const narrFirstRe =
    /(?:^|\s)(CLEARING\/\d+\/\d+\s+\d{1,4}\s+\d{2}-\d{2}-\d{4}\s+\d{2}-\d{2}-\d{4})/gi;
  while ((m = narrFirstRe.exec(chunk)) !== null) {
    starts.add(m.index + (m[0].length - m[1].length));
  }

  const narrLeadRe =
    /(?:^|\s)((?:UPI\/|NEFT-|IMPS-|ACHDR\/|RTGS-|MBK\/|ATM\/|PRCR\/)[^\d]{0,80}?\d{1,4}\s+\d{2}-\d{2}-\d{4}\s+\d{2}-\d{2}-\d{4})/gi;
  while ((m = narrLeadRe.exec(chunk)) !== null) {
    starts.add(m.index + (m[0].length - m[1].length));
  }

  return starts;
}

const ROW_START_TAIL_RES: RegExp[] = [
  /^\s+\d{1,4}\s+\d{2}-\d{2}-\d{4}\b/,
  /^\s+\d{2}-\d{2}-\d{4}\s+\d{2}-\d{2}-\d{4}\s+(?!Opening)/i,
  /^\s+\d{2}\/\d{2}\/\d{4}\s/,
  /^\s+\d{2}\/\d{2}\/\d{2}\s/,
  /^\s+\d{1,2}\s+[A-Za-z]{3}\s+\d{2,4}\s/,
  /^\s+\d{1,2}-[A-Za-z]{3}-\d{2,4}\s/i,
  /^\s+\d{1,2}-[A-Za-z]{3}-\d{4}\s/i,
  /^\s+(?:UPI|NEFT|IMPS|ACHDR|CLEARING|MBK|TRTR|MBK)\//i,
  /^\s+(?:CLEARING\/|UPI\/|NEFT-|ACHDR\/|IMPS|RTGS|MBK\/|ATM\/|PRCR\/)/i,
  /^\s+\d{1,2}\s+[A-Za-z]{3}\s+\d{1,2}\s+[A-Za-z]{3}\s+(?:BY\s*TRANSFER|TO\s*(?:TRANSFER|RTGS|NEFT)|UPI|NEFT|IMPS)/i,
  /^\s+\d+\s+\d{2}-\d{2}-\d{4}\s+\d{2}-\d{2}-\d{4}\s/i,
  /^\s+\d{1,2}\s+[A-Za-z]{3}\s+'?\d{2}\s+/i,
];

/** Split a continuous OCR data chunk into one string per transaction row (all banks/CC). */
export function splitOcrTransactionRows(chunk: string): string[] {
  if (!chunk.trim()) return [];

  const starts = new Set<number>([0]);

  for (const idx of collectUniversalRowStarts(chunk)) {
    starts.add(idx);
  }

  const amountEndRe = /[\d,]+(?:\.\d{2}|\d{2}(?:,\d{2}){1,2})\b/g;
  let m: RegExpExecArray | null;
  while ((m = amountEndRe.exec(chunk)) !== null) {
    const afterAmount = m.index + m[0].length;
    const tail = chunk.slice(afterAmount, afterAmount + 48);
    const space = tail.match(/^\s+/);
    if (!space) continue;
    for (const probe of ROW_START_TAIL_RES) {
      if (probe.test(tail)) {
        starts.add(afterAmount + space[0].length);
        break;
      }
    }
  }

  const sorted = [...starts].sort((a, b) => a - b);
  return sorted
    .map((s, i) => chunk.slice(s, sorted[i + 1]).trim())
    .filter((row) => row.length > 0 && rowHasAmount(row));
}

function extractRowsFromOcrPage(page: string): string[] {
  const trimmed = trimPageFooter(fixOcrAmountTypos(page));
  if (!trimmed) return [];

  const header = findTableDataStart(trimmed);
  if (header) {
    const data = trimPageFooter(fixOcrAmountTypos(trimmed.slice(header.index + header.length)));
    return splitOcrTransactionRows(data);
  }

  if (trimmed.length > 350 && /\d{2}[-\/]\d{2}[-\/]\d{2,4}/.test(trimmed) && rowHasAmount(trimmed)) {
    return splitOcrTransactionRows(trimmed);
  }

  return [trimmed];
}

/**
 * True when text looks like PaddleOCR merged pages (few long lines, many dates).
 * Digital PDF text is left unchanged.
 */
export function isOcrMergedLayout(fullText: string): boolean {
  const lines = fullText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length === 0) return false;
  if (lines.length === 1) return lines[0].length > 400;

  const lengths = lines.map((l) => l.length);
  const avg = lengths.reduce((a, b) => a + b, 0) / lengths.length;
  const longRatio = lengths.filter((l) => l > 400).length / lines.length;
  const dates = (fullText.match(/\d{2}[-\/]\d{2}[-\/]\d{2,4}/g) || []).length;

  if (avg > 350 && longRatio > 0.12) return true;
  if (dates > lines.length * 4 && avg > 180) return true;
  return false;
}

/**
 * Normalize OCR statement text into line-per-row layout for all extractors.
 * Digital PDF input passes through unchanged when layout is already row-oriented.
 */
export function normalizeStatementText(fullText: string): string {
  if (!fullText?.trim()) return fullText;
  if (!isOcrMergedLayout(fullText)) return fullText;

  if (isExtractDebug()) {
    console.log('[Normalize] OCR merged layout → splitting into extraction rows');
  }

  fullText = fixOcrAmountTypos(fullText);

  const pages = fullText.split(/\n{2,}/);
  const pageList = pages.length > 1 ? pages : fullText.split(/\r?\n/).filter(Boolean);

  const headerLines: string[] = [];
  const rows: string[] = [];

  for (const page of pageList) {
    const trimmed = trimPageFooter(page);
    const header = findTableDataStart(trimmed);

    if (header && headerLines.length === 0) {
      headerLines.push(trimmed.slice(0, header.index + header.length).trim());
    }

    rows.push(...extractRowsFromOcrPage(page));
  }

  if (rows.length === 0) return fullText;

  if (isExtractDebug()) {
    console.log(`[Normalize] ${pageList.length} OCR page(s) → ${rows.length} row line(s)`);
  }

  return [...headerLines, ...rows].join('\n');
}
