# Install PaddleOCR for scanned bank / credit card statements.
# Requires Python 3.8-3.12 (paddlepaddle has no wheel for Python 3.14+).

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot

function Get-PythonExe {
    if ($env:PADDLEOCR_PYTHON -and (Test-Path $env:PADDLEOCR_PYTHON)) {
        return $env:PADDLEOCR_PYTHON
    }

    $pyLauncher = Get-Command py -ErrorAction SilentlyContinue
    if ($pyLauncher) {
        foreach ($ver in @("3.12", "3.11", "3.10", "3.9", "3.8")) {
            try {
                $out = & py "-$ver" -c "import sys; print(sys.executable)" 2>$null
                if ($LASTEXITCODE -eq 0 -and $out) { return $out.Trim() }
            } catch {}
        }
    }

    foreach ($name in @("python3.12", "python3.11", "python3", "python")) {
        $cmd = Get-Command $name -ErrorAction SilentlyContinue
        if ($cmd) {
            $ver = & $cmd.Source --version 2>&1
            if ($ver -match "3\.(8|9|10|11|12)") { return $cmd.Source }
        }
    }

    return $null
}

$pythonExe = Get-PythonExe
if (-not $pythonExe) {
    Write-Host ""
    Write-Host "ERROR: No Python 3.8-3.12 found." -ForegroundColor Red
    Write-Host "Python 3.14 is NOT supported by paddlepaddle."
    Write-Host ""
    Write-Host "Install Python 3.12, then re-run:"
    Write-Host "  winget install Python.Python.3.12"
    Write-Host "  npm run ocr:setup"
    Write-Host ""
    exit 1
}

Write-Host "Using Python: $pythonExe"
& $pythonExe -m pip install --upgrade pip setuptools wheel
& $pythonExe -m pip install -r "$Root\requirements-ocr.txt"

Write-Host ""
Write-Host "Verifying PaddleOCR..."
& $pythonExe -c "from paddleocr import PaddleOCR; print('PaddleOCR OK')"

Write-Host ""
Write-Host "Optional - add to .env if python/python3 on PATH is wrong version:"
Write-Host ('  PADDLEOCR_PYTHON="' + $pythonExe + '"')
Write-Host ""
Write-Host "Scanned bank and credit card statements use PaddleOCR only."
