/**
 * JSON output format matching taxlink_ocr bank and credit-card outputs.
 */
import { z } from 'zod';

const balanceTypeSchema = z.enum(['CR', 'DR']);
const num = z.number();
const numOrNull = z.number().nullable();
const dateStr = z.string().nullable().optional();
const str = z.string().nullable().optional();
const strOrNull = z.union([z.string(), z.null()]).optional();

export const openingBalanceSchema = z.object({
  date: dateStr,
  balance: numOrNull.optional(),
  balance_type: balanceTypeSchema.optional(),
});

export const closingBalanceSchema = z.object({
  date: dateStr,
  balance: numOrNull.optional(),
  balance_type: balanceTypeSchema.optional(),
});

export const statementSummarySchema = z.object({
  opening_balance: openingBalanceSchema.optional(),
  closing_balance: closingBalanceSchema.optional(),
});

export const bankTransactionSchema = z.object({
  date: dateStr,
  narration: strOrNull,
  withdrawal_dr: numOrNull.optional(),
  deposit_cr: numOrNull.optional(),
  balance: num.optional(),
  balance_type: balanceTypeSchema.optional(),
});

export const bankOutputSchema = z.object({
  statement_summary: statementSummarySchema.optional(),
  transactions: z.array(bankTransactionSchema),
});

export const creditCardTransactionSchema = z.object({
  date: dateStr,
  description: strOrNull,
  amount: num,
  dr_cr: balanceTypeSchema,
});

export const creditCardSummarySchema = z.object({
  previous_balance: num.nullable().optional(),
  total_spends: num.nullable().optional(),
  payments_received: num.nullable().optional(),
  cash_advances: num.nullable().optional(),
  closing_balance: num.nullable().optional(),
});

export const creditCardOutputSchema = z.object({
  account_type: z.literal('credit_card'),
  account_name: strOrNull,
  summary: creditCardSummarySchema.optional(),
  transactions: z.array(creditCardTransactionSchema),
});

// Keep credit-card first: bankOutputSchema has optional fields and would otherwise
// accidentally match CreditCardOutput because extra keys are allowed by Zod by default.
export const extractionResultSchema = z.union([creditCardOutputSchema, bankOutputSchema]);

export type BankOutput = z.infer<typeof bankOutputSchema>;
export type CreditCardOutput = z.infer<typeof creditCardOutputSchema>;
export type ExtractionResult = z.infer<typeof extractionResultSchema>;

export const SCHEMA_VERSION = '1.0';
