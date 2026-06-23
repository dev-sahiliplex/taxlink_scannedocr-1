#!/usr/bin/env bash
# Install PaddleOCR for scanned bank / credit card statements (Linux/macOS/Docker).
# Requires Python 3.8-3.12.

set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"

find_python() {
  if [[ -n "${PADDLEOCR_PYTHON:-}" ]] && command -v "$PADDLEOCR_PYTHON" &>/dev/null; then
    echo "$PADDLEOCR_PYTHON"
    return 0
  fi
  for cmd in python3.12 python3.11 python3.10 python3 python; do
    if command -v "$cmd" &>/dev/null; then
      ver="$("$cmd" --version 2>&1 || true)"
      if echo "$ver" | grep -qE '3\.(8|9|10|11|12)'; then
        echo "$cmd"
        return 0
      fi
    fi
  done
  return 1
}

PY="$(find_python)" || {
  echo "ERROR: No Python 3.8-3.12 found. Install python3.11 or python3.12, then re-run."
  exit 1
}

echo "Using Python: $PY"
"$PY" -m pip install --upgrade pip setuptools wheel
"$PY" -m pip install -r "$ROOT/requirements-ocr.txt"

echo ""
echo "Verifying PaddleOCR..."
"$PY" -c "from paddleocr import PaddleOCR; print('PaddleOCR OK')"

echo ""
echo "Optional — set in .env or Docker if 'python' is not on PATH:"
echo "  PADDLEOCR_PYTHON=$PY"
