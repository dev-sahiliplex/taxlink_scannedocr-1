import { classifyDocument, type DocumentType } from '../classify';
import { extractImagePdfBank } from './imagepdfbank';
import { extractImagePdfCreditCard } from './imagepdfcreditcard';
import { normalizeStatementText } from './normalizeStatementText';
import type { ExtractionResult } from '../schemas';

function countTransactions(result: ExtractionResult | null | undefined): number {
  if (!result) return 0;
  return 'transactions' in result && Array.isArray(result.transactions) ? result.transactions.length : 0;
}

function confidenceFrom(fullText: string, result: ExtractionResult): number {
  const txCount = countTransactions(result);
  return fullText.length > 100 ? Math.min(0.95, 0.5 + txCount * 0.05) : 0.3;
}

function emptyBankResult(): ExtractionResult {
  return { statement_summary: {}, transactions: [] };
}

export function extractFromImageOcr(
  fullText: string,
  expectedDocumentType?: 'bank_statement' | 'credit_card'
): {
  documentType: DocumentType;
  result: ExtractionResult;
  confidence: number;
} {
  const normalizedText = normalizeStatementText(fullText);
  const documentType = expectedDocumentType ?? classifyDocument(normalizedText);

  if (documentType === 'credit_card') {
    const creditCardResult = extractImagePdfCreditCard(fullText);
    const result = creditCardResult ?? emptyBankResult();
    return {
      documentType: creditCardResult ? 'credit_card' : 'unknown',
      result,
      confidence: confidenceFrom(fullText, result),
    };
  }

  if (documentType === 'bank_statement') {
    const result = extractImagePdfBank(fullText);
    applyBankPostProcess(fullText, result);
    return {
      documentType: countTransactions(result) > 0 ? 'bank_statement' : 'unknown',
      result,
      confidence: confidenceFrom(fullText, result),
    };
  }

  const creditCardResult = extractImagePdfCreditCard(fullText);
  if (creditCardResult && countTransactions(creditCardResult) > 0) {
    return {
      documentType: 'credit_card',
      result: creditCardResult,
      confidence: confidenceFrom(fullText, creditCardResult),
    };
  }

  const bankResult = extractImagePdfBank(fullText);
  applyBankPostProcess(fullText, bankResult);
  return {
    documentType: countTransactions(bankResult) > 0 ? 'bank_statement' : 'unknown',
    result: bankResult,
    confidence: confidenceFrom(fullText, bankResult),
  };
}

function applyBankPostProcess(fullText: string, result: ExtractionResult): void {
  if (!('statement_summary' in result && result.statement_summary)) return;

  const { opening_balance, closing_balance } = result.statement_summary;
  const transactions = result.transactions;

  if (fullText.includes('Union Bank') && fullText.includes('Statement Period')) {
    const lines = fullText.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    const extractedTransactions: typeof transactions = [];

    for (const line of lines) {
      const match = line.match(
        /^(\d+)(\d{2}\/\d{2}\/\d{4})([A-Z]\d+)(.+?)(\d+(?:\.\d+)?)\s*\((Cr|Dr)\)\s*(\d+(?:\.\d+)?)\s*\((Cr|Dr)\)$/
      );
      if (!match) continue;

      const [, , dateStr, , narration, amtStr, amountType, balStr, balanceType] = match;
      const [day, month, year] = dateStr.split('/');
      const normalizedDate = `${year}-${month}-${day}`;
      const amount = parseFloat(amtStr);
      const balance = parseFloat(balStr);

      const exists = transactions.some(
        (transaction) =>
          transaction.date === normalizedDate &&
          transaction.balance === balance &&
          transaction.narration === narration.trim()
      );
      if (exists) continue;

      extractedTransactions.push({
        date: normalizedDate,
        narration: narration.trim() || null,
        withdrawal_dr: amountType === 'Dr' ? amount : null,
        deposit_cr: amountType === 'Cr' ? amount : null,
        balance,
        balance_type: balanceType === 'Cr' ? 'CR' : 'DR',
      });
    }

    if (extractedTransactions.length > 0) {
      transactions.push(...extractedTransactions);
      transactions.sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''));
    }
  }

  if (opening_balance && !opening_balance.date && transactions.length > 0) {
    opening_balance.date = transactions[transactions.length - 1].date;
  }
  if (closing_balance && !closing_balance.date && transactions.length > 0) {
    closing_balance.date = transactions[0].date;
  }
}
