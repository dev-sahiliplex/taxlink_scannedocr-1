# TaxLink ScannedOCR

Independent scanned/image PDF extraction service for TaxLink bank statements and credit card statements.

This module is intentionally separated from `taxlink_ocr` because scanned document processing depends on Python and PaddleOCR. It does not use digital PDF text-layer extraction.

## Scope

Supported inputs:

- Scanned bank statement PDFs
- Image-based bank statement PDFs
- Scanned credit card statement PDFs
- Image-based credit card statement PDFs

Processing flow:

```text
PDF -> page PNG images -> image preprocessing -> PaddleOCR -> OCR text reconstruction -> bank/credit-card parsing -> JSON
```

## Output Contract

The final `result` JSON uses the same bank and credit-card schemas as `taxlink_ocr`, so existing consumers can continue reading the same fields.

### Bank Statement

```json
{
  "statement_summary": {
    "opening_balance": {
      "date": "YYYY-MM-DD",
      "balance": 0,
      "balance_type": "CR"
    },
    "closing_balance": {
      "date": "YYYY-MM-DD",
      "balance": 0,
      "balance_type": "CR"
    }
  },
  "transactions": [
    {
      "date": "YYYY-MM-DD",
      "narration": "string",
      "withdrawal_dr": 0,
      "deposit_cr": null,
      "balance": 0,
      "balance_type": "CR"
    }
  ]
}
```

### Credit Card Statement

```json
{
  "account_type": "credit_card",
  "account_name": "string",
  "summary": {
    "previous_balance": 0,
    "total_spends": 0,
    "payments_received": 0,
    "cash_advances": null,
    "closing_balance": 0
  },
  "transactions": [
    {
      "date": "YYYY-MM-DD",
      "description": "string",
      "amount": 0,
      "dr_cr": "DR"
    }
  ]
}
```

## API

| Method | Endpoint | Description |
| --- | --- | --- |
| `POST` | `/api/documents/register` | Register/upload a PDF document |
| `POST` | `/api/jobs` | Start scanned OCR processing |
| `GET` | `/api/jobs/[jobId]` | Poll job status |
| `GET` | `/api/jobs/[jobId]/result` | Fetch final JSON |
| `GET` | `/api/jobs/[jobId]/validate` | Validate stored result against schema |
| `GET` | `/api/artifacts/[jobId]` | List debug page images/OCR text when enabled |

Start job body:

```json
{
  "documentId": "document-id",
  "documentType": "bank_statement",
  "pdfPassword": "optional"
}
```

`documentType` can be `bank_statement` or `credit_card`.

## Setup

```bash
npm install
cp .env.example .env
npm run db:migrate
npm run ocr:setup
npm run dev
```

Linux setup:

```bash
npm run ocr:setup:linux
```

PaddleOCR requires Python 3.8-3.12. In production, set `PADDLEOCR_PYTHON` to the Python executable that has `paddleocr` installed.

## Key Files

- `lib/pipeline.ts` - OCR-only scanned/image PDF pipeline
- `lib/ocrPipeline.ts` - PDF/image to page image conversion and OCR orchestration
- `lib/ocr.ts` - PaddleOCR process bridge
- `scripts/paddleocr_page.py` - PaddleOCR page runner and layout reconstruction
- `lib/extract/index.ts` - scanned bank/credit-card extraction routing
- `lib/extract/imagepdfbank.ts` - OCR-specific bank statement parsers
- `lib/extract/imagepdfcreditcard.ts` - OCR-specific credit-card parser entry point
- `lib/schemas.ts` - shared bank/credit-card output schemas

