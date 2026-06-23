/**
 * Post-process OCR text to fix common errors and improve quality
 */

/**
 * Clean up OCR text for 26AS tax documents
 */
export function cleanOcrText26AS(text: string): string {
  let cleaned = text;

  const wordFixes: Record<string, string> = {
    'Dedacted': 'Deducted',
    'Dedncted': 'Deducted',
    'Fay': 'Tax',
    'Tox': 'Tax',
    'Sonrce': 'Source',
    'Dedactor': 'Deductor',
    'Dedncror': 'Deductor',
    'Credired': 'Credited',
    'Deposired': 'Deposited',
    'Transacrion': 'Transaction',
    'Dednctor': 'Deductor',
  };

  for (const [wrong, correct] of Object.entries(wordFixes)) {
    cleaned = cleaned.replace(new RegExp(wrong, 'gi'), correct);
  }

  cleaned = cleaned.replace(/\s+/g, ' ');
  cleaned = cleaned.split('\n').map(line => line.trim()).join('\n');

  return cleaned;
}

/**
 * Extract structured data from 26AS OCR text.
 * Handles both clean digital-PDF text and garbled OCR output.
 *
 * Deductor summary line format (from digital PDF):
 *   [serial] NAME_OF_DEDUCTOR TAN totalAmount totalTax totalTds
 * e.g.: BHILAI STEEL PLANT SAIL JBPC00812A 15947984.70 159740.00 159740.00
 */
export function extractStructuredData26AS(text: string): {
  deductors: Array<{
    name: string;
    tan: string;
    totalAmount: number;
    totalTax: number;
    totalTds: number;
  }>;
} {
  const deductors: Array<{
    name: string;
    tan: string;
    totalAmount: number;
    totalTax: number;
    totalTds: number;
  }> = [];

  console.log('[26AS Structured] Starting extraction from OCR text');

  // TAN: exactly 4 uppercase letters + 5 digits + 1 uppercase letter
  const TAN_RE = /\b([A-Z]{4}\d{5}[A-Z])\b/g;
  // Amount: digits (with optional commas) followed by a decimal point and 1-2 digits
  const AMOUNT_RE = /([\d,]+\.\d{1,2})/g;

  const lines = text.split('\n');

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    // Skip header/legend/section-title lines
    if (/Sr\.?\s*No\.?|Name of Deductor|TAN of Deductor|Total Amount|Total Tax|Total TDS|No Transactions/i.test(line)) {
      continue;
    }

    // Find TAN on this line
    TAN_RE.lastIndex = 0;
    const tanMatch = TAN_RE.exec(line);
    if (!tanMatch) continue;

    const tan = tanMatch[1];
    const tanIndex = tanMatch.index;

    // Name is everything before the TAN, strip leading serial number
    const beforeTan = line.substring(0, tanIndex).trim();
    const nameMatch = beforeTan.match(/^(?:\d+\s+)?(.+)$/);
    let name = nameMatch ? nameMatch[1].trim() : beforeTan;
    name = name.replace(/\s+/g, ' ').trim();

    if (!name) continue;

    // Collect amounts from the rest of this line, then next 1-2 lines if needed
    const amounts: number[] = [];
    const afterTan = line.substring(tanIndex + tan.length);

    AMOUNT_RE.lastIndex = 0;
    let amtMatch: RegExpExecArray | null;
    while ((amtMatch = AMOUNT_RE.exec(afterTan)) !== null) {
      const val = parseFloat(amtMatch[1].replace(/,/g, ''));
      if (!isNaN(val) && val >= 0) amounts.push(val);
    }

    for (let j = i + 1; j <= Math.min(i + 2, lines.length - 1) && amounts.length < 3; j++) {
      AMOUNT_RE.lastIndex = 0;
      while ((amtMatch = AMOUNT_RE.exec(lines[j])) !== null) {
        const val = parseFloat(amtMatch[1].replace(/,/g, ''));
        if (!isNaN(val) && val >= 0) amounts.push(val);
      }
    }

    if (amounts.length < 3) {
      console.log('[26AS Structured] Not enough amounts for deductor:', name, tan, amounts);
      continue;
    }

    const totalAmount = amounts[0];
    const totalTax = amounts[1];
    const totalTds = amounts[2];

    console.log('[26AS Structured] Found deductor:', name, tan, totalAmount, totalTax, totalTds);
    deductors.push({ name, tan, totalAmount, totalTax, totalTds });
  }

  console.log('[26AS Structured] Total deductors found:', deductors.length);
  return { deductors };
}
