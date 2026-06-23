# Statement samples (test data)

Extract archives from your Downloads folder once:

```powershell
# Requires 7-Zip (https://www.7-zip.org/)
$7z = "C:\Program Files\7-Zip\7z.exe"
& $7z x "$env:USERPROFILE\Downloads\bank.7z"      -o"data\samples\bank" -y
& $7z x "$env:USERPROFILE\Downloads\creditall.7z" -o"data\samples\credit-card" -y
```

## Layout

```
data/samples/
  bank/           # One folder per bank format (AXIS1, HDFC1, BOB1, sbi1, …)
  credit-card/    # One folder per card issuer (hdfc, axis, icici1, …)
```

Each folder holds PDF statements used to validate extractors.

## Run tests

```powershell
npm run test:samples              # digital PDF text (fast)
npm run test:samples -- --full    # include PaddleOCR for scanned PDFs
npm run test:samples -- --ocr-only  # OCR only where text layer is empty
npm run extract:pdf -- "data/samples/bank/HDFC1/….pdf" bank_statement
```

## Runtime data (not samples)

| Path | Purpose |
|------|---------|
| `data/uploads/` | Files uploaded via the app |
| `data/artifacts/` | OCR page text cache per job |

These are gitignored; samples stay under `data/samples/`.
