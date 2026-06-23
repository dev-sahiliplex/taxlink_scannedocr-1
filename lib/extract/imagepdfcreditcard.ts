/**
 * OCR / scanned-PDF credit card statement extraction.
 */
import type { CreditCardOutput } from '../schemas';
import { normalizeStatementText } from './normalizeStatementText';
import { normalizeDate, parseMoney } from './transactionTokens';

const CARD_NAME_PATTERNS = [
  /\b(HDFC\s+Bank\s+Credit\s+Card)\b/i,
  /\b(ICICI\s+Bank\s+Credit\s+Card)\b/i,
  /\b(Axis\s+Bank\s+.*?Credit\s+Card)\b/i,
  /\b(SBI\s+Card)\b/i,
  /\b(BOBCARD(?:\s+\w+)?)\b/i,
  /\b(RBL\s+.*?Credit\s+Card)\b/i,
  /\b(Kotak\s+.*?Credit\s+Card)\b/i,
  /\b(AU\s+.*?Credit\s+Card)\b/i,
];

function roundCurrency(value: number): number {
  return Math.round(value * 100) / 100;
}

function findFirstAmount(text: string, patterns: RegExp[]): number | null {
  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (!match) continue;
    const rawAmount = match[1] ?? match[2];
    const amount = rawAmount ? parseMoney(rawAmount) : undefined;
    if (amount !== undefined) return amount;
  }
  return null;
}

function extractAccountName(fullText: string): string | null {
  for (const pattern of CARD_NAME_PATTERNS) {
    const match = fullText.match(pattern);
    if (match?.[1]) return match[1].replace(/\s+/g, ' ').trim();
  }
  if (/credit\s+card/i.test(fullText)) return 'Credit Card';
  return null;
}

function normalizeDrCr(raw: string | undefined, description: string, amountRaw: string): 'CR' | 'DR' {
  const token = raw?.replace(/\./g, '').toUpperCase();
  if (token === 'CR' || token === 'CREDIT' || token === 'C') return 'CR';
  if (token === 'DR' || token === 'DEBIT' || token === 'D') return 'DR';
  if (/payment|received|refund|reversal|cashback|credit/i.test(description)) return 'CR';
  if (/^-/.test(amountRaw.trim())) return 'CR';
  return 'DR';
}

function cleanDescription(description: string): string | null {
  const cleaned = description
    .replace(/\b(?:INR|Rs\.?|Amount|Debit|Credit|Dr\.?|Cr\.?)\b\s*$/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || null;
}

function parseTransactions(fullText: string): CreditCardOutput['transactions'] {
  const lines = fullText.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const transactions: CreditCardOutput['transactions'] = [];
  const seen = new Set<string>();

  const rowPatterns = [
    /^(\d{1,2}\/\d{1,2}\/\d{2,4})\s+(.+?)\s+(-?[\d,]+(?:\.\d{2})?)\s*(CR|DR|Cr|Dr|Credit|Debit|C|D)?$/i,
    /^(\d{1,2}[- ](?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*[- ]\d{2,4})\s+(.+?)\s+(-?[\d,]+(?:\.\d{2})?)\s*(CR|DR|Cr|Dr|Credit|Debit|C|D)?$/i,
    /^(\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+'?\d{2,4})\s+(.+?)\s+(-?[\d,]+(?:\.\d{2})?)\s*(CR|DR|Cr|Dr|Credit|Debit|C|D)?$/i,
  ];

  for (const line of lines) {
    if (/^(date|transaction\s+summary|domestic\s+transactions|international\s+transactions|total|summary|payment\s+summary)\b/i.test(line)) {
      continue;
    }

    for (const pattern of rowPatterns) {
      const match = line.match(pattern);
      if (!match) continue;

      const date = normalizeDate(match[1]?.replace(/'/g, ''));
      const amount = parseMoney(match[3] ?? '');
      if (!date || amount === undefined || amount === 0) continue;

      const description = cleanDescription(match[2] ?? '');
      const drCr = normalizeDrCr(match[4], match[2] ?? '', match[3] ?? '');
      const absoluteAmount = Math.abs(amount);
      const key = `${date}|${description ?? ''}|${absoluteAmount.toFixed(2)}|${drCr}`;
      if (seen.has(key)) continue;
      seen.add(key);

      transactions.push({
        date,
        description,
        amount: absoluteAmount,
        dr_cr: drCr,
      });
      break;
    }
  }

  return transactions;
}

export function extractImagePdfCreditCard(fullText: string): CreditCardOutput | null {
  fullText = normalizeStatementText(fullText);
  const lower = fullText.toLowerCase();

  if (
    !lower.includes('credit card') &&
    !lower.includes('card statement') &&
    !lower.includes('total amount due') &&
    !lower.includes('minimum amount due') &&
    !lower.includes('payment due date')
  ) {
    return null;
  }

  const transactions = parseTransactions(fullText);
  if (transactions.length === 0) return null;

  const previousBalance = findFirstAmount(fullText, [
    /(?:previous\s+(?:balance|amount\s+due)|opening\s+balance)[^\d-]{0,80}(-?[\d,]+(?:\.\d{2})?)/i,
  ]);
  const totalSpends =
    findFirstAmount(fullText, [
      /(?:total\s+spends|purchase[s]?\s*&?\s*debits?|new\s+purchases)[^\d-]{0,80}(-?[\d,]+(?:\.\d{2})?)/i,
    ]) ??
    roundCurrency(transactions.filter((transaction) => transaction.dr_cr === 'DR').reduce((sum, transaction) => sum + transaction.amount, 0));
  const paymentsReceived =
    findFirstAmount(fullText, [
      /(?:payments?\s*(?:received|&?\s*credits?)|payment\s+credits?)[^\d-]{0,80}(-?[\d,]+(?:\.\d{2})?)/i,
    ]) ??
    roundCurrency(transactions.filter((transaction) => transaction.dr_cr === 'CR').reduce((sum, transaction) => sum + transaction.amount, 0));
  const cashAdvances = findFirstAmount(fullText, [
    /cash\s+advances?[^\d-]{0,80}(-?[\d,]+(?:\.\d{2})?)/i,
  ]);
  const closingBalance = findFirstAmount(fullText, [
    /(?:total\s+amount\s+due|closing\s+balance|total\s+payment\s+due)[^\d-]{0,80}(-?[\d,]+(?:\.\d{2})?)/i,
  ]);

  return {
    account_type: 'credit_card',
    account_name: extractAccountName(fullText),
    summary: {
      previous_balance: previousBalance,
      total_spends: totalSpends,
      payments_received: paymentsReceived,
      cash_advances: cashAdvances,
      closing_balance: closingBalance,
    },
    transactions,
  };
}
