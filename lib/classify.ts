/**
 * Classify scanned financial statement text.
 * ScannedOCR supports only bank statements and credit card statements.
 */
export type DocumentType = 'bank_statement' | 'credit_card' | 'unknown';

const BANK_KEYWORDS = [
  'statement of account',
  'opening balance',
  'closing balance',
  'running balance',
  'transaction',
  'debit',
  'credit',
  'bank statement',
  'account statement',
  'balance brought forward',
  'balance carried forward',
  'statement of transactions',
  'savings account',
  'current account',
  'withdrawal',
  'deposit',
  'icici bank',
  'hdfc bank',
  'axis bank',
  'sbi',
  'canara bank',
  'bank of baroda',
];

const CREDIT_CARD_KEYWORDS = [
  'credit card',
  'billing period',
  'billing cycle',
  'total amount due',
  'minimum amount due',
  'minimum due',
  'credit limit',
  'previous statement dues',
  'card no',
  'card number',
  'payment due date',
  'statement date',
  'domestic transactions',
  'international transactions',
  'available credit',
  'reward points',
  'cash advance',
  'finance charge',
  'hdfc bank credit card',
  'icici bank credit card',
  'sbi card',
  'axis bank credit card',
  'kotak credit card',
  'rbl credit card',
  'indusind bank credit card',
  'bob financial',
  'bobcard',
  'scapia',
  'au credit card',
];

export function classifyDocument(text: string): DocumentType {
  const lower = text.toLowerCase();
  const bankScore = BANK_KEYWORDS.filter((keyword) => lower.includes(keyword.toLowerCase())).length;
  const creditCardScore = CREDIT_CARD_KEYWORDS.filter((keyword) =>
    lower.includes(keyword.toLowerCase())
  ).length;

  const creditCardPatterns = [
    /credit card/i,
    /card number.*xxxx/i,
    /total amount due/i,
    /minimum amount due/i,
    /payment due date/i,
    /billing cycle/i,
    /credit limit/i,
  ];
  const hasCreditCardPattern = creditCardPatterns.some((pattern) => pattern.test(text));

  const bankStatementPatterns = [
    /statement\s+of\s+account/i,
    /account\s+statement/i,
    /opening\s+balance/i,
    /closing\s+balance/i,
    /ifsc\s*[:]/i,
    /account\s+no/i,
    /withdrawal/i,
    /deposit/i,
    /transaction\s+date/i,
    /value\s+date/i,
  ];
  const bankPatternCount = bankStatementPatterns.filter((pattern) => pattern.test(text)).length;

  if (hasCreditCardPattern || creditCardScore >= 3) return 'credit_card';
  if (bankPatternCount >= 2 || bankScore >= 3) return 'bank_statement';
  if (creditCardScore > bankScore) return 'credit_card';
  if (bankScore > 0) return 'bank_statement';
  return 'unknown';
}
