/**
 * OCR / scanned-PDF bank statement extraction.
 * OCR-only bank parsers for scanned statement layouts.
 */
import type { BankOutput } from '../schemas';
import { normalizeDate } from './transactionTokens';
import { normalizeStatementText } from './normalizeStatementText';

function emptyOrHyphenToNull(s: string): string | null {
  const t = (s ?? '').trim();
  return t === '' || t === '-' ? null : t;
}

function summaryDate(value: string | undefined | null): string | undefined {
  return value === null ? undefined : value;
}


/**
 * Bank of Baroda bob World app format (Serial / Transaction Date / Debit / Credit / Balance).
 * Sample: document (1).pdf — 34-page scanned BOB statement.
 */
function extractImagePdfBankFromBOBFormat1(fullText: string): BankOutput | null {
  const rawLines = fullText.split(/\r?\n/);

  let headerIdx = -1;
  for (let i = 0; i < rawLines.length; i++) {
    const l = rawLines[i].toLowerCase();
    if (l.includes('serial') && l.includes('transaction') && l.includes('description') && l.includes('balance')) {
      headerIdx = i;
      break;
    }
  }
  if (headerIdx === -1) return null;

  let dataStart = headerIdx + 1;
  while (dataStart < rawLines.length) {
    const l = rawLines[dataStart].trim().toLowerCase();
    if (
      !l ||
      /^(no\b|date\b|number\b)/i.test(l) ||
      l.startsWith('serial') ||
      l.startsWith('transaction') ||
      l.startsWith('value') ||
      l.startsWith('description') ||
      l.startsWith('cheque') ||
      l.startsWith('debit') ||
      l.startsWith('credit') ||
      l.startsWith('balance')
    ) {
      dataStart++;
      continue;
    }
    break;
  }

  const transactions: BankOutput['transactions'] = [];
  const allDates: string[] = [];
  let openingBalance: number | undefined;
  let openingDate: string | undefined;
  let openingBalanceType: 'CR' | 'DR' | undefined;
  let prevBalance: number | undefined;
  const pendingNarrationLines: string[] = [];

  for (let i = dataStart; i < rawLines.length; i++) {
    const line = rawLines[i].trim();
    if (!line) continue;

    if (/note:|computer-generated|statement is generated|page\s+\d+\s+of\s+\d+|maintained in the bank|\(through bob world|^account statement from\b/i.test(line)) {
      continue;
    }

    if (
      /^(account details|account name|branch name|account number|ifsc code|micr code|account type|customer address|branch address)$/i.test(line) ||
      /^(serial|no\b|transaction|value|description|cheque|debit|credit|balance)\b/i.test(line)
    ) {
      continue;
    }

    let rowMatch = line.match(/^(\d+)\s+(\d{2}[-\/]\d{2}[-\/]\d{4})(?:\s+(.*))?$/);
    if (!rowMatch) {
      rowMatch = line.match(/^(\d+)(\d{2}[-\/]\d{2}[-\/]\d{4})(?:\s+(.*))?$/);
    }
    if (!rowMatch) {
      const mNarr = line.match(
        /^((?:CLEARING\/|UPI\/|NEFT-|ACHDR\/|IMPS|RTGS|MBK\/|ATM\/)\S*)\s+(\d{1,4})\s+(\d{2}[-\/]\d{2}[-\/]\d{4})\s+(\d{2}[-\/]\d{2}[-\/]\d{4})\s+(.*)$/i
      );
      if (mNarr) {
        rowMatch = ['', mNarr[2], mNarr[3], `${mNarr[4]} ${mNarr[1]} ${mNarr[5]}`] as unknown as RegExpMatchArray;
      }
    }
    if (!rowMatch) {
      const m = line.match(/^(\d{2}[-\/]\d{2}[-\/]\d{4})\s+(\d{2}[-\/]\d{2}[-\/]\d{4})\s+(.*)$/);
      if (m) rowMatch = ['', '0', m[1], `${m[2]} ${m[3]}`] as unknown as RegExpMatchArray;
      else {
        const m2 = line.match(/^(\d{2}[-\/]\d{2}[-\/]\d{4})(?:\s+(.*))?$/);
        if (m2) rowMatch = ['', '0', m2[1], m2[2] ?? ''] as unknown as RegExpMatchArray;
      }
    }

    if (!rowMatch) {
      if (!/^[-\s]+$/.test(line)) {
        pendingNarrationLines.push(line);
      }
      continue;
    }

    const txnDate = normalizeDate(rowMatch[2]) ?? undefined;
    let rest = (rowMatch[3] ?? '').trim().replace(/\s+@\s*\d*\s*$/, '');
    if (!txnDate) {
      pendingNarrationLines.length = 0;
      continue;
    }

    while (i + 1 < rawLines.length && (!rest || !/[\d,]+\.\d{2,3}/.test(rest))) {
      const nextLine = rawLines[i + 1].trim();
      if (!nextLine) {
        i++;
        continue;
      }
      if (
        /^(\d+)\s+(\d{2}[-\/]\d{2}[-\/]\d{4})/.test(nextLine) ||
        /^(\d+)(\d{2}[-\/]\d{2}[-\/]\d{4})/.test(nextLine) ||
        /^\d{2}[-\/]\d{2}[-\/]\d{4}\b/.test(nextLine)
      ) {
        break;
      }
      if (/note:|computer-generated|statement is generated|page\s+\d+\s+of\s+\d+/i.test(nextLine)) {
        break;
      }
      rest = `${rest} ${nextLine}`.trim();
      i++;
    }

    if (/opening\s+balance/i.test(rest)) {
      const ob = rest.match(/opening\s+balance\s+([\d,]+\.\d{2,3})/i);
      if (ob) {
        openingDate = txnDate;
        openingBalance = parseFloat(ob[1].replace(/,/g, ''));
        openingBalanceType = openingBalance < 0 ? 'DR' : 'CR';
        prevBalance = openingBalance;
        pendingNarrationLines.length = 0;
        continue;
      }
    }

    const parsed = rest.match(
      /^(.*?)(?:\s+((?:[\d,]+\.\d{2,3})|-))\s+((?:[\d,]+\.\d{2,3})|-)\s+([\d,]+\.\d{2,3})(?:\s*(CR|DR))?\s*$/i
    );
    const parsedBF = !parsed
      ? rest.match(/^([\d,]+\.\d{2,3})\s+(.*?)\s*((?:[\d,]+\.\d{2,3})|-)(?:\s+((?:[\d,]+\.\d{2,3})|-))?\s*$/i)
      : null;
    const parsedTwo =
      !parsed && !parsedBF
        ? rest
            .replace(/^\d{2}[-\/]\d{2}[-\/]\d{4}\s+/, '')
            .match(/^(.*?)\s+([\d,]+\.\d{2,3})\s+([\d,]+\.\d{2,3})\s*$/i)
        : null;
    const parsedTwoMid =
      !parsed && !parsedBF && !parsedTwo
        ? rest
            .replace(/^\d{2}[-\/]\d{2}[-\/]\d{4}\s+/, '')
            .match(/^(.*?)\s+([\d,]+\.\d{2,3})\s+([\d,]+\.\d{2,3})(?:\s|$)/i)
        : null;
    const restNoValDate = rest.replace(/^\d{2}[-\/]\d{2}[-\/]\d{4}\s+/, '').trim();
    const parsedAmtOnly =
      !parsed && !parsedBF && !parsedTwo && !parsedTwoMid
        ? restNoValDate.match(/^([\d,]+\.\d{1,3})\s+([\d,]+\.\d{1,3})\s*$/i)
        : null;
    if (!parsed && !parsedBF && !parsedTwo && !parsedTwoMid && !parsedAmtOnly) {
      continue;
    }

    let descPart: string;
    let debitStr: string;
    let creditStr: string;
    let balanceStr: string;
    let explicitType: 'CR' | 'DR' | undefined;

    if (parsed) {
      descPart = (parsed[1] ?? '').trim();
      debitStr = parsed[2];
      creditStr = parsed[3];
      balanceStr = parsed[4];
      explicitType = parsed[5] ? (parsed[5].toUpperCase() as 'CR' | 'DR') : undefined;
      descPart = descPart.replace(/^\d{2}[-\/]\d{2}[-\/]\d{4}(?:\s+|$)/, '').trim();
    } else if (parsedBF) {
      balanceStr = parsedBF[1];
      descPart = (parsedBF[2] ?? '').trim();
      const amt1 = parsedBF[3] ?? '-';
      const amt2 = parsedBF[4] ?? '-';
      if (amt1 !== '-' && amt2 !== '-') {
        debitStr = amt1;
        creditStr = amt2;
      } else if (amt1 !== '-') {
        debitStr = '-';
        creditStr = amt1;
      } else {
        debitStr = '-';
        creditStr = '-';
      }
      explicitType = undefined;
      descPart = descPart.replace(/^\d{2}[-\/]\d{2}[-\/]\d{4}(?:\s+|$)/, '').trim();
    } else if (parsedAmtOnly) {
      descPart = '';
      const amt = parseFloat(parsedAmtOnly[1].replace(/,/g, ''));
      balanceStr = parsedAmtOnly[2];
      const balanceVal = parseFloat(balanceStr.replace(/,/g, ''));
      if (prevBalance != null && !Number.isNaN(balanceVal) && !Number.isNaN(amt)) {
        if (balanceVal < prevBalance - 0.001) {
          debitStr = String(amt);
          creditStr = '-';
        } else {
          debitStr = '-';
          creditStr = String(amt);
        }
      } else {
        debitStr = '-';
        creditStr = String(amt);
      }
      explicitType = undefined;
    } else {
      const twoMatch = parsedTwo ?? parsedTwoMid;
      if (!twoMatch) continue;
      descPart = (twoMatch[1] ?? '').trim();
      const amt = parseFloat(twoMatch[2].replace(/,/g, ''));
      balanceStr = twoMatch[3];
      const balanceVal = parseFloat(balanceStr.replace(/,/g, ''));
      if (prevBalance != null && !Number.isNaN(balanceVal) && !Number.isNaN(amt)) {
        if (balanceVal < prevBalance - 0.001) {
          debitStr = String(amt);
          creditStr = '-';
        } else {
          debitStr = '-';
          creditStr = String(amt);
        }
      } else {
        debitStr = '-';
        creditStr = String(amt);
      }
      explicitType = undefined;
    }
    if (descPart === '-') descPart = '';

    const debit = debitStr === '-' ? null : parseFloat(debitStr.replace(/,/g, ''));
    const credit = creditStr === '-' ? null : parseFloat(creditStr.replace(/,/g, ''));
    const balance = parseFloat(balanceStr.replace(/,/g, ''));

    if (Number.isNaN(balance)) {
      continue;
    }

    if (/opening\s+balance/i.test(descPart)) {
      openingDate = txnDate;
      openingBalance = balance;
      openingBalanceType = explicitType ?? (balance < 0 ? 'DR' : 'CR');
      pendingNarrationLines.length = 0;
      continue;
    }

    const postNarrationLines: string[] = [];
    while (i + 1 < rawLines.length) {
      const nextLine = rawLines[i + 1].trim();
      if (!nextLine) {
        i++;
        continue;
      }
      if (
        /^(\d+)\s+\d{2}[-\/]\d{2}[-\/]\d{4}/.test(nextLine) ||
        /^\d+\d{2}[-\/]\d{2}[-\/]\d{4}/.test(nextLine) ||
        /^\d{2}[-\/]\d{2}[-\/]\d{4}\b/.test(nextLine)
      ) break;
      if (/note:|computer-generated|statement is generated|page\s+\d+\s+of\s+\d+|maintained in the bank|\(through bob world|^account statement from\b/i.test(nextLine)) break;
      if (/^(account details|account name|serial|no\b|transaction date|value date|description|cheque|debit|credit|balance)\b/i.test(nextLine)) break;
      if (/^(NEFT-[A-Z0-9]|IMPS\/P2A\/\d|UPI\/\d{9}|ATM\/CASH\/|PRCR\/[A-Z]|CHARGES FOR\b)/i.test(nextLine)) break;
      if (/^[A-Z]{2,8}\/[A-Z0-9]/i.test(nextLine)) break;
      if (/^\d{2}[-\/]\d{2}[-\/]\d{4}/.test(nextLine) && /[\d,]+\.\d{2,3}/.test(nextLine)) break;
      postNarrationLines.push(nextLine);
      i++;
    }

    const pendingNarration = pendingNarrationLines.join(' ').replace(/\s+/g, ' ').trim();
    pendingNarrationLines.length = 0;
    const narration = [descPart, pendingNarration, ...postNarrationLines].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();

    const withdrawal_dr = debit != null && !Number.isNaN(debit) && debit > 0 ? debit : null;
    const deposit_cr = credit != null && !Number.isNaN(credit) && credit > 0 ? credit : null;
    let balanceType: 'CR' | 'DR';
    if (explicitType) {
      balanceType = explicitType;
    } else if (balance < 0) {
      balanceType = 'DR';
    } else if (withdrawal_dr != null && deposit_cr == null) {
      balanceType = 'DR';
    } else {
      balanceType = 'CR';
    }

    transactions.push({
      date: txnDate,
      narration: emptyOrHyphenToNull(narration) ?? null,
      withdrawal_dr,
      deposit_cr,
      balance,
      balance_type: balanceType,
    });
    allDates.push(txnDate);
    prevBalance = balance;
  }

  if (transactions.length === 0) return null;

  if (openingBalance == null) {
    const first = transactions[0];
    const firstBal = first.balance ?? 0;
    openingBalance = firstBal + (first.withdrawal_dr ?? 0) - (first.deposit_cr ?? 0);
    openingDate = first.date ?? allDates[0];
    openingBalanceType = openingBalance < 0 ? 'DR' : 'CR';
  }

  const last = transactions[transactions.length - 1];
  const closingBalance = last.balance;
  const closingDate = last.date ?? allDates[allDates.length - 1];
  const closingBalanceType: 'CR' | 'DR' = closingBalance != null && closingBalance < 0 ? 'DR' : 'CR';

  return {
    statement_summary: {
      opening_balance:
        openingDate != null || openingBalance != null
          ? {
              date: summaryDate(openingDate),
              balance: openingBalance,
              balance_type: openingBalanceType ?? 'CR',
            }
          : undefined,
      closing_balance:
        closingDate != null || closingBalance != null
          ? {
              date: summaryDate(closingDate),
              balance: closingBalance,
              balance_type: closingBalanceType,
            }
          : undefined,
    },
    transactions,
  };
}

/**
 * Bank of Baroda branch portal format (DD-MM-YY + PARTICULARS + BALANCE Cr/Dr).
 * OCR layout: "DATE  PARTICULARS  CHQ.NO.  WITHDRAWALS  DEPOSITS  BALANCE".
 */
function extractImagePdfBankFromBOBFormat3(fullText: string): BankOutput | null {
  const rawLines = fullText.split(/\r?\n/);

  let headerIdx = -1;
  for (let i = 0; i < rawLines.length; i++) {
    const l = rawLines[i].toLowerCase();
    if (
      l.includes('date') &&
      l.includes('particulars') &&
      l.includes('withdrawals') &&
      l.includes('deposits') &&
      l.includes('balance')
    ) {
      headerIdx = i;
      break;
    }
  }
  if (headerIdx === -1) return null;

  const SKIP_RE =
    /^page\s+total|^grand\s+total|^page\s+no|^-{5,}|^note:|cheques\s+received|unless\s+the|within\s+15\s+days|computer.generated|^abbreviations|^clrbal|^unclr\s+bal|^we\s+are\s+committed|^please\s+contact|^helpline\s+no|^branch\s+phone|^micr\s+code|^as\s+on\s+\d|^transaction\s+details|^transaction\s+details\s+page|^https?:\/\/|barb0arethx|bank\s+of\s+baroda.*date|areth\s+surat|^address:|retd\s+-\s+returned|^sp\s+-|^ec\s+-|pending\s+penal|this\s+is\s+a\s+computer|end\s+of\s+statement/i;
  const HEADER_RE =
    /^(date\s+particulars|a\/c\s+(name|number)|account\s+open|statement\s+of\s+account|joint\s+holders|scheme\s+description|nomination|ckyc\s+number|tel\s+no|city\s*:|pin\s+code|^relationship|ifsc\s+code)/i;

  const TX_DATE_RE = /^(\d{2}\s*-\s*\d{2}\s*-\s*\d{2})\s+(.*)/;
  const BAL_RE = /([\d,]+\.\d{2})\s*(Cr|Dr)\s*$/i;
  const AMT_RE = /([\d,]+\.\d{2})/g;

  const transactions: BankOutput['transactions'] = [];
  let openingBalance: number | undefined;
  let openingDate: string | undefined;
  let previousBalance: number | undefined;

  for (let i = headerIdx + 1; i < rawLines.length; i++) {
    const line = rawLines[i].trim();
    if (!line) continue;
    if (SKIP_RE.test(line) || HEADER_RE.test(line)) continue;

    const txMatch = line.match(TX_DATE_RE);
    if (!txMatch) continue;

    const txnDate = normalizeDate(txMatch[1].replace(/\s+/g, ''));
    if (!txnDate) continue;

    const rest = txMatch[2].trim();

    if (/^b\s*\/\s*f\b/i.test(rest)) {
      const openingMatch = BAL_RE.exec(rest);
      if (openingMatch) {
        openingBalance = parseFloat(openingMatch[1].replace(/,/g, ''));
        openingDate = txnDate;
        previousBalance = openingBalance;
      }
      continue;
    }

    const balanceMatch = BAL_RE.exec(rest);
    if (!balanceMatch) continue;

    const balance = parseFloat(balanceMatch[1].replace(/,/g, ''));
    const balanceTypeToken = balanceMatch[2];
    if (Number.isNaN(balance)) continue;

    const beforeBalance = rest.slice(0, balanceMatch.index).trim();

    const amounts: number[] = [];
    let amountMatch: RegExpExecArray | null;
    AMT_RE.lastIndex = 0;
    while ((amountMatch = AMT_RE.exec(beforeBalance)) !== null) {
      amounts.push(parseFloat(amountMatch[1].replace(/,/g, '')));
    }
    if (amounts.length === 0) continue;

    const txAmount = amounts[amounts.length - 1];

    let narrationPart = beforeBalance
      .replace(/[\d,]+\.\d{2}\s*$/, '')
      .replace(/\s+\d{6,}\s*$/, '')
      .trim();

    let continuation = '';
    if (i + 1 < rawLines.length) {
      const next = rawLines[i + 1].trim();
      if (next && !TX_DATE_RE.test(next) && !SKIP_RE.test(next) && !HEADER_RE.test(next)) {
        continuation = next;
        i++;
      }
    }

    const narration = [narrationPart, continuation]
      .filter(Boolean)
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();

    let withdrawal_dr: number | null = null;
    let deposit_cr: number | null = null;
    if (txAmount > 0) {
      if (previousBalance !== undefined) {
        const diff = balance - previousBalance;
        if (Math.abs(diff - txAmount) <= 0.02) deposit_cr = txAmount;
        else if (Math.abs(diff + txAmount) <= 0.02) withdrawal_dr = txAmount;
        else if (diff < 0) withdrawal_dr = txAmount;
        else deposit_cr = txAmount;
      } else {
        deposit_cr = txAmount;
      }
    }
    previousBalance = balance;

    const txnBalanceType: 'CR' | 'DR' = balanceTypeToken.toUpperCase() === 'DR' ? 'DR' : 'CR';

    transactions.push({
      date: txnDate,
      narration: emptyOrHyphenToNull(narration) ?? null,
      withdrawal_dr,
      deposit_cr,
      balance,
      balance_type: txnBalanceType,
    });
  }

  if (transactions.length === 0) return null;

  const last = transactions[transactions.length - 1];
  const closingBalance = last.balance ?? undefined;
  const closingDate = last.date ?? undefined;
  const openingBalanceType: 'CR' | 'DR' = (openingBalance ?? 0) < 0 ? 'DR' : 'CR';
  const closingBalanceType: 'CR' | 'DR' = (closingBalance ?? 0) < 0 ? 'DR' : 'CR';

  return {
    statement_summary: {
      opening_balance:
        openingDate != null || openingBalance != null
          ? { date: summaryDate(openingDate), balance: openingBalance, balance_type: openingBalanceType }
          : undefined,
      closing_balance:
        closingDate != null || closingBalance != null
          ? { date: summaryDate(closingDate), balance: closingBalance, balance_type: closingBalanceType }
          : undefined,
    },
    transactions,
  };
}

/**
 * Bank of Baroda portal format (DATE/NARRATION/WITHDRAWAL(DR)/DEPOSIT(CR)/BALANCE).
 * OCR layout can split narration around the date line.
 */
function extractImagePdfBankFromBOBFormat2(fullText: string): BankOutput | null {
  let rawLines = fullText.split(/\r?\n/);

  let headerIdx = -1;
  for (let i = 0; i < rawLines.length; i++) {
    const l = rawLines[i].toLowerCase();
    const hasCoreColumns = l.includes('date') && l.includes('narration') && l.includes('withdrawal');
    const hasCreditOrBalance = l.includes('deposit') || l.includes('balance');
    if (hasCoreColumns && hasCreditOrBalance) {
      headerIdx = i;
      break;
    }
  }
  if (headerIdx === -1) {
    for (let i = 0; i < rawLines.length; i++) {
      const line = rawLines[i].trim();
      if (/^\d{2}-\d{2}-\d{4}\s+/.test(line) && /[\d,]+\.\d{2}\s+[\d,]+\.\d{2}\s*(Cr|Dr)\b/i.test(line)) {
        headerIdx = i - 1;
        break;
      }
    }
  }

  const SKIP_RE =
    /page\s+\d+\s*[|\/]\s*\d+|https?:\/\/|customer care|1800\s*[57]\d{3}|bank has revised|please call|^abbreviations|^account related|^base branch|^important messages|^sp\s*-|^ec\s*-|^mb\s*-|^si\s*-|^obc\s*-|^ecs\s*-|^int\s*-|^cbi\s*-|^retd\s*-|^daue\s*-|^inchgs\s*-|^islixn\s*-|to strengthen|bank never ask|^subscribe|video answers/i;
  const HEADER_RE =
    /^(date\s+narration|honest infotech|statement of transactions|your account statement|a summary of|relationship type|current account\s+inr|total\s+\(inr\)|customer id\s*-|ckyc no)/i;
  const NEW_NARR_RE =
    /^(NEFT-[A-Z0-9]|UPI\/\d{9}|IMPS\/P2A\/\d|ATM\/CASH\/|PRCR\/[A-Z]|CHARGES FOR\b|SMS Charges\b|RTGS\b|ACH\s)/i;
  const TAIL_NEXT_NARR_RE =
    /\b(?:NEFT-[A-Z0-9]|UPI\/\d{9}|IMPS\/P2A\/\d|ATM\/CASH\/|PRCR\/[A-Z]|CHARGES FOR\b|SMS Charges\b|RTGS\b|ACH\s)/i;
  const TX_AND_BAL_RE = /([\d,]+\.\d{2})\s+([\d,]+\.\d{2})\s*(Cr|Dr)\b/gi;
  const ONE_BAL_RE = /([\d,]+\.\d{2})\s*(Cr|Dr)\b/i;

  if (headerIdx === -1 || rawLines.some((line) => line.length > 500)) {
    const rowLines: string[] = [];
    const pageTexts = fullText.split(/\n{2,}/).map((page) => page.trim()).filter(Boolean);
    const pages = pageTexts.length > 0 ? pageTexts : rawLines;

    for (const pageText of pages) {
      let page = pageText
        .replace(/\b(?:Video Answers for your Banking Queries|SUBSCRIBE|Subscribe to Bank of Baroda on YouTube)[\s\S]*?$/i, '')
        .replace(/\bPage\s+\d+\s*[|I]\s*\d+\b[\s\S]*?$/i, '')
        .replace(/\b1800\s+5700\b[\s\S]*?$/i, '')
        .replace(/\s+/g, ' ')
        .trim();

      const headerMatch = page.match(/\bDATE\s+NARRATION\s+CHQ\.?NO\.?\s+WITHDRAWAL\s*\(DR\)\s+DEPOSIT\s*\(CR\)\s+BALANCE\s*/i);
      if (headerMatch?.index != null) {
        page = page.slice(headerMatch.index + headerMatch[0].length).trim();
      } else {
        page = page.replace(/^[\s\S]*?\b(?:\(CR\)\s+)?BALANCE\s+/i, '').trim();
      }

      const dateMatches = [...page.matchAll(/\b\d{2}-\d{2}-\d{4}\b/g)]
        .filter((match) => match.index != null)
        .map((match) => ({ raw: match[0], index: match.index! }))
        .filter((match) => {
          const before = page.slice(Math.max(0, match.index - 50), match.index);
          const after = page.slice(match.index + match.raw.length, match.index + match.raw.length + 180);
          if (/period\s+from|statement\s+period|as\s+on|for\s+the\s+period|-\s*$/i.test(before)) return false;
          return /(?:opening\s+balance|closing\s+balance|[\d,]+\.\d{2}\s+[\d,]+\.\d{2}\s*(?:Cr|Dr)\b)/i.test(after);
        });

      let previousAmountEnd = 0;
      for (let i = 0; i < dateMatches.length; i++) {
        const current = dateMatches[i];
        const next = dateMatches[i + 1];
        const prefixRaw = page.slice(previousAmountEnd, current.index).trim();
        const segment = page.slice(current.index + current.raw.length, next ? next.index : page.length).trim();
        let prefix = prefixRaw
          .replace(/^[\s\S]*?\b(?:\(CR\)\s+)?BALANCE\s+/i, '')
          .replace(/\b(?:Statement of transactions|CURRENT ACCOUNT|DATE NARRATION|CHQ\.?NO\.?|WITHDRAWAL\s*\(DR\)|DEPOSIT\s*\(CR\)|BALANCE)\b/gi, ' ')
          .replace(/\s+/g, ' ')
          .trim();
        if (
          !prefix ||
          prefix.length > 180 ||
          !/(?:UPI\/|UPl\/|NEFT-|IMPS\/|PRCR\/|ATM\/|RTGS|ACHDR\/|CHARGES FOR\b|SMS Charges\b)/i.test(prefix)
        ) {
          prefix = '';
        }

        let cleanedSegment = segment
          .replace(/\b(?:Statement of transactions|CURRENT ACCOUNT|DATE NARRATION|CHQ\.?NO\.?|WITHDRAWAL\s*\(DR\)|DEPOSIT\s*\(CR\))\b/gi, ' ')
          .replace(/\s+/g, ' ')
          .trim();

        if (/^Opening\s+Balance\b/i.test(cleanedSegment) || /^Closing\s+Balance\b/i.test(cleanedSegment)) {
          const balanceMatch = cleanedSegment.match(/^(Opening|Closing)\s+Balance\s+([\d,]+\.\d{2})\s*(Cr|Dr)\b/i);
          if (balanceMatch) rowLines.push(`${current.raw} ${balanceMatch[1]} Balance ${balanceMatch[2]} ${balanceMatch[3]}`);
          previousAmountEnd = current.index + current.raw.length + (segment.match(/(?:Opening|Closing)\s+Balance\s+[\d,]+\.\d{2}\s*(Cr|Dr)\b/i)?.index ?? 0) + (balanceMatch?.[0].length ?? 0);
          continue;
        }

        const amountMatch = cleanedSegment.match(/([\d,]+\.\d{2})\s+([\d,]+\.\d{2})\s*(Cr|Dr)\b/i);
        if (!amountMatch || amountMatch.index == null) continue;

        const narration = [prefix, cleanedSegment.slice(0, amountMatch.index).trim()]
          .filter(Boolean)
          .join(' ')
          .replace(/\s+/g, ' ')
          .trim();
        rowLines.push(`${current.raw} ${narration} ${amountMatch[1]} ${amountMatch[2]} ${amountMatch[3]}`.trim());

        const rawAmountMatch = segment.match(/([\d,]+\.\d{2})\s+([\d,]+\.\d{2})\s*(Cr|Dr)\b/i);
        if (rawAmountMatch?.index != null) {
          previousAmountEnd = current.index + current.raw.length + rawAmountMatch.index + rawAmountMatch[0].length;
        }
      }
    }

    if (rowLines.length > 0) {
      rawLines = ['DATE NARRATION CHQ.NO. WITHDRAWAL (DR) DEPOSIT (CR) BALANCE', ...rowLines];
      headerIdx = 0;
    }
  }

  if (headerIdx === -1) return null;

  const transactions: BankOutput['transactions'] = [];
  let openingBalance: number | undefined;
  let openingDate: string | undefined;
  let closingBalance: number | undefined;
  let closingDate: string | undefined;
  let previousBalance: number | undefined;
  const pendingLines: string[] = [];

  for (let i = headerIdx + 1; i < rawLines.length; i++) {
    const line = rawLines[i].trim();
    if (!line) continue;
    const dateMatch = line.match(/^(\d{2}-\d{2}-\d{4})\s*(.*)/);
    if (!dateMatch) {
      if (SKIP_RE.test(line) || HEADER_RE.test(line)) continue;
      if (!/^[-\s]+$/.test(line)) pendingLines.push(line);
      continue;
    }

    const txnDate = normalizeDate(dateMatch[1]);
    if (!txnDate) {
      pendingLines.length = 0;
      continue;
    }

    const rest = dateMatch[2].trim();

    if (/^closing\s+balance\b/i.test(rest)) {
      const closingMatch = ONE_BAL_RE.exec(rest);
      if (closingMatch) {
        closingBalance = parseFloat(closingMatch[1].replace(/,/g, ''));
        closingDate = txnDate;
      }
      pendingLines.length = 0;
      continue;
    }

    if (/^opening\s+balance\b/i.test(rest)) {
      const openingMatch = ONE_BAL_RE.exec(rest);
      if (openingMatch) {
        openingBalance = parseFloat(openingMatch[1].replace(/,/g, ''));
        openingDate = txnDate;
        previousBalance = openingBalance;
      }
      pendingLines.length = 0;
      continue;
    }

    TX_AND_BAL_RE.lastIndex = 0;
    const txAndBalMatches = [...rest.matchAll(TX_AND_BAL_RE)];
    const txAndBalMatch = txAndBalMatches.length > 0 ? txAndBalMatches[txAndBalMatches.length - 1] : null;
    if (!txAndBalMatch || txAndBalMatch.index == null) {
      pendingLines.length = 0;
      continue;
    }

    const narrationInLine = rest.slice(0, txAndBalMatch.index).trim();
    const txAmount = parseFloat(txAndBalMatch[1].replace(/,/g, ''));
    const balance = parseFloat(txAndBalMatch[2].replace(/,/g, ''));
    const balanceTypeToken = txAndBalMatch[3];
    const matchToken = txAndBalMatch[0] ?? '';
    const narrationTailRaw = rest.slice((txAndBalMatch.index ?? 0) + matchToken.length).trim();

    let narrationTail = narrationTailRaw;
    let carryNarration = '';
    const tailMarker = narrationTailRaw.match(TAIL_NEXT_NARR_RE);
    if (tailMarker && tailMarker.index != null) {
      if (tailMarker.index === 0) {
        carryNarration = narrationTailRaw;
        narrationTail = '';
      } else {
        narrationTail = narrationTailRaw.slice(0, tailMarker.index).trim();
        carryNarration = narrationTailRaw.slice(tailMarker.index).trim();
      }
    }

    if (Number.isNaN(balance)) {
      pendingLines.length = 0;
      continue;
    }

    let postNarration = '';
    let j = i + 1;
    while (j < rawLines.length && !rawLines[j].trim()) j++;
    if (j < rawLines.length) {
      const next = rawLines[j].trim();
      const isDate = /^\d{2}-\d{2}-\d{4}[\s$]/.test(next);
      const isNewNarration = NEW_NARR_RE.test(next);
      const isSkipOrHeader = SKIP_RE.test(next) || HEADER_RE.test(next);
      if (!isDate && !isNewNarration && !isSkipOrHeader) {
        postNarration = next;
        i = j;
      }
    }

    const narration = normalizeBobNarration(
      [...pendingLines, narrationInLine, narrationTail, postNarration]
      .filter(Boolean)
      .join(' ')
    );
    pendingLines.length = 0;
    if (carryNarration) {
      pendingLines.push(carryNarration);
    }

    let withdrawal_dr: number | null = null;
    let deposit_cr: number | null = null;
    if (txAmount > 0) {
      if (previousBalance !== undefined) {
        const diff = balance - previousBalance;
        if (Math.abs(diff - txAmount) <= 0.02) deposit_cr = txAmount;
        else if (Math.abs(diff + txAmount) <= 0.02) withdrawal_dr = txAmount;
        else if (diff < 0) withdrawal_dr = txAmount;
        else deposit_cr = txAmount;
      } else {
        deposit_cr = txAmount;
      }
    }
    previousBalance = balance;

    const txnBalanceType: 'CR' | 'DR' = balanceTypeToken.toUpperCase() === 'DR' ? 'DR' : 'CR';

    transactions.push({
      date: txnDate,
      narration: emptyOrHyphenToNull(narration) ?? null,
      withdrawal_dr,
      deposit_cr,
      balance,
      balance_type: txnBalanceType,
    });
  }

  if (transactions.length === 0) return null;

  if (closingBalance == null) {
    const last = transactions[transactions.length - 1];
    closingBalance = last.balance ?? undefined;
    closingDate = last.date ?? undefined;
  }

  const openingBalanceType: 'CR' | 'DR' = (openingBalance ?? 0) < 0 ? 'DR' : 'CR';
  const closingBalanceType: 'CR' | 'DR' = (closingBalance ?? 0) < 0 ? 'DR' : 'CR';

  return {
    statement_summary: {
      opening_balance:
        openingDate != null || openingBalance != null
          ? { date: summaryDate(openingDate), balance: openingBalance, balance_type: openingBalanceType }
          : undefined,
      closing_balance:
        closingDate != null || closingBalance != null
          ? { date: summaryDate(closingDate), balance: closingBalance, balance_type: closingBalanceType }
          : undefined,
    },
    transactions,
  };
}

/**
 * OCR bank statement dispatcher.
 */
export function extractImagePdfBank(fullText: string): BankOutput {
  const rawLowerText = fullText.toLowerCase();
  if (
    (rawLowerText.includes('bank of baroda') || rawLowerText.includes('barb0') || rawLowerText.includes('bob world')) &&
    (
      (/withdrawal\s*\(dr\)/i.test(fullText) && /deposit\s*\(cr\)/i.test(fullText)) ||
      /\d{2}-\d{2}-\d{4}\s+.*?[\d,]+\.\d{2}\s+[\d,]+\.\d{2}\s*(?:Cr|Dr)\b/i.test(fullText)
    )
  ) {
    const rawBob2Result = extractImagePdfBankFromBOBFormat2(fullText);
    if (rawBob2Result && rawBob2Result.transactions.length >= 1) return rawBob2Result;
  }

  fullText = normalizeStatementText(fullText);
  const lowerText = fullText.toLowerCase();

  // Bank of Baroda branch portal format (DD-MM-YY + PARTICULARS + B/F opening marker)
  if (
    (lowerText.includes('bank of baroda') || lowerText.includes('barb0')) &&
    lowerText.includes('particulars') &&
    /withdrawals/i.test(fullText) &&
    /deposits/i.test(fullText) &&
    (/\bb\s*\/\s*f\b/i.test(fullText) || /page\s+total\s*:/i.test(fullText)) &&
    /\d{2}\s*-\s*\d{2}\s*-\s*\d{2}\b/.test(fullText)
  ) {
    const bob3Result = extractImagePdfBankFromBOBFormat3(fullText);
    if (bob3Result && bob3Result.transactions.length >= 1) return bob3Result;
  }

  // Bank of Baroda portal format (DATE/NARRATION/WITHDRAWAL(DR)/DEPOSIT(CR)/BALANCE)
  if (
    (lowerText.includes('bank of baroda') || lowerText.includes('barb0') || lowerText.includes('bob world')) &&
    (
      (/withdrawal\s*\(dr\)/i.test(fullText) && /deposit\s*\(cr\)/i.test(fullText)) ||
      /\d{2}-\d{2}-\d{4}\s+.*?[\d,]+\.\d{2}\s+[\d,]+\.\d{2}\s*(?:Cr|Dr)\b/i.test(fullText)
    )
  ) {
    const bob2Result = extractImagePdfBankFromBOBFormat2(fullText);
    if (bob2Result && bob2Result.transactions.length >= 1) return bob2Result;
  }

  // Bank of Baroda bob World app format (Serial/Transaction Date/Description/Debit/Credit/Balance)
  if (
    (lowerText.includes('bank of baroda') || lowerText.includes('barb0') || lowerText.includes('bob world')) &&
    /serial\s*\n?\s*no|serial\b/i.test(fullText) &&
    /transaction\s*\n?\s*date|transaction\b/i.test(fullText) &&
    /description/i.test(fullText) &&
    /debit/i.test(fullText) &&
    /credit/i.test(fullText) &&
    /balance/i.test(fullText)
  ) {
    const bob1Result = extractImagePdfBankFromBOBFormat1(fullText);
    if (bob1Result && bob1Result.transactions.length >= 1) return bob1Result;
  }


  return { transactions: [], statement_summary: {} };
}
