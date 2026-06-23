#!/usr/bin/env python3
"""
PaddleOCR (pip) — single page OCR for bank / credit card statements.
Outputs layout-aware lines (top-to-bottom, columns joined with double spaces).
Supports PaddleOCR 2.x (ocr.ocr) API.
"""
from __future__ import annotations

import os
import sys
from typing import Any


def _box_metrics(box: list[list[float]]) -> tuple[float, float, float]:
    ys = [p[1] for p in box]
    xs = [p[0] for p in box]
    cy = sum(ys) / len(ys)
    h = max(ys) - min(ys) if ys else 12.0
    lx = min(xs) if xs else 0.0
    return cy, h, lx


def _cluster_into_rows(
    items: list[tuple[float, float, float, str]],
) -> list[list[tuple[float, str]]]:
    if not items:
        return []

    items.sort(key=lambda t: (t[0], t[2]))
    heights = sorted(t[1] for t in items if t[1] > 0)
    median_h = heights[len(heights) // 2] if heights else 14.0
    y_threshold = max(8.0, median_h * 0.55)

    rows: list[list[tuple[float, str]]] = []
    current: list[tuple[float, str]] = []
    row_y: float | None = None

    for cy, _h, lx, text in items:
        if row_y is None or abs(cy - row_y) <= y_threshold:
            current.append((lx, text))
            row_y = cy if row_y is None else (row_y + cy) / 2
        else:
            if current:
                rows.append(current)
            current = [(lx, text)]
            row_y = cy

    if current:
        rows.append(current)
    return rows


def _format_rows(rows: list[list[tuple[float, str]]]) -> str:
    lines: list[str] = []
    for row in rows:
        row.sort(key=lambda t: t[0])
        line = "  ".join(t[1] for t in row if t[1].strip())
        if line.strip():
            lines.append(line)
    return "\n".join(lines)


def _parse_ocr_result(result: list[Any]) -> str:
    items: list[tuple[float, float, float, str]] = []
    for page in result:
        if not page:
            continue
        for entry in page:
            if not entry or len(entry) < 2:
                continue
            box, rec = entry[0], entry[1]
            text = (rec[0] if rec else "") or ""
            text = str(text).strip()
            if not text:
                continue
            cy, h, lx = _box_metrics(box)
            items.append((cy, h, lx, text))
    return _format_rows(_cluster_into_rows(items))


def _run(image_path: str, lang: str) -> str:
    from paddleocr import PaddleOCR

    ocr = PaddleOCR(use_angle_cls=True, lang=lang, show_log=False)
    result = ocr.ocr(image_path, cls=True) or []
    return _parse_ocr_result(result)


def main() -> int:
    if len(sys.argv) < 2:
        return 0

    # Suppress Paddle/PaddleOCR download and info logs on stderr
    os.environ.setdefault("GLOG_minloglevel", "3")
    os.environ.setdefault("FLAGS_log_level", "3")

    image_path = sys.argv[1]
    lang = sys.argv[2] if len(sys.argv) > 2 else "en"

    try:
        import paddleocr  # noqa: F401
    except ImportError:
        print(
            "PaddleOCR not installed. Run: npm run ocr:setup",
            file=sys.stderr,
        )
        return 2

    try:
        text = _run(image_path, lang)
    except Exception as exc:
        print(f"PaddleOCR error: {exc}", file=sys.stderr)
        return 1

    sys.stdout.write(text)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
