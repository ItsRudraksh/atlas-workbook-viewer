#!/usr/bin/env python3
"""
Reads one or more raw trade Excel workbooks (Export Ch 29/30 and/or Import extracts)
and streams a compact canonical JSON snapshot to stdout for AES-256-GCM encryption.
Zero DuckDB dependency — uses openpyxl read_only streaming.
"""
import hashlib
import json
import re
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import openpyxl

NA_TOKENS = {"", "n/a", "na", "null", "none", "-", "--", "nil"}
WITHHELD_RE = re.compile(r"^(M\s*/\s*S\.?\s*)?TO[\s\-]+(THE[\s\-]+)?ORDER\b", re.I)
DERIVED_SHEET_RE = re.compile(
    r"\b(detail|summary|pivot|thio|colchicine|colc\d*|hyoscine|hyosicine|country\s*(wise|hbb|col|thio))\b",
    re.I,
)

EXPORT_REQUIRED = {"exporter names", "importer names", "foreign country"}
IMPORT_REQUIRED = {"exporter names", "importer names", "origin country"}


def clean_str(val: Any) -> str:
    if val is None:
        return ""
    s = str(val).strip()
    if s.lower() in NA_TOKENS:
        return ""
    return re.sub(r"\s+", " ", s)


def clean_num(val: Any) -> float | None:
    if val is None or val == "":
        return None
    if isinstance(val, (int, float)):
        return float(val)
    s = str(val).strip().replace(",", "")
    if not s or s.lower() in NA_TOKENS:
        return None
    try:
        return float(s)
    except ValueError:
        return None


def parse_date(val: Any) -> str:
    if val is None or val == "":
        return ""
    if isinstance(val, datetime):
        return val.strftime("%Y-%m-%d")
    s = str(val).strip()
    if not s or s.lower() in NA_TOKENS:
        return ""
    if re.match(r"^\d{4}-\d{2}-\d{2}", s):
        return s[:10]
    for fmt in ("%d-%b-%Y", "%d-%m-%Y", "%Y-%m-%d", "%d/%m/%Y", "%m/%d/%Y", "%d-%B-%Y"):
        try:
            return datetime.strptime(s, fmt).strftime("%Y-%m-%d")
        except ValueError:
            continue
    return ""


def normalize_unit_kg(qty: float | None, unit: str) -> float | None:
    if qty is None:
        return None
    u = unit.upper().strip()
    if u in ("KGS", "KG", "KILOGRAM", "KILOGRAMS"):
        return qty
    if u in ("GMS", "GM", "G", "GRAM", "GRAMS"):
        return qty / 1000.0
    if u in ("MT", "MTS", "TON", "TONS", "TONNE", "TONNES"):
        return qty * 1000.0
    return None


def classify_material(desc: str, unit: str) -> str:
    d = desc.upper()
    u = unit.upper().strip()
    if any(k in d for k in ("IMPURIT", "WORKING STD", "REF STD", "REFERENCE STD", "REFERENCE STANDARD", "ANALYTICAL STD", "LAB USE", "FOR R&D", "R & D", "SAMPLE", "FOC", "FREE OF COST", "NO COMMERCIAL VALUE")):
        return "IMPURITY_STD"
    if any(k in d for k in ("INTERMEDIATE", "FR179642", "KB1-", "10 DAB", "10-DAB", "7-TROC", "7,10 DI TROC", "PODOPHYLLOTOXIN", "HYDROXY BENZYL")):
        return "INTERMEDIATE"
    if u in ("MGS", "MG", "NOS", "PCS", "UNT", "VLS", "VIAL", "VIALS", "AMP", "BOT"):
        return "IMPURITY_STD"
    return "API"


def is_full_raw_export_schema(headers_norm: set[str], max_row: int | None) -> bool:
    if not EXPORT_REQUIRED.issubset(headers_norm):
        return False
    has_rich = ("hs code" in headers_norm) or ("bill no." in headers_norm) or ("exporter address & state" in headers_norm)
    return (len(headers_norm) >= 14 and has_rich) or (max_row is not None and max_row >= 5000)


def is_working_sheet(name: str, headers_norm: set[str], max_row: int | None, workbook_has_full_raw: bool) -> bool:
    low = name.strip().lower()
    if low == "sheet2" or DERIVED_SHEET_RE.search(low):
        return True
    if not (EXPORT_REQUIRED.issubset(headers_norm) or IMPORT_REQUIRED.issubset(headers_norm)):
        return True
    if workbook_has_full_raw and EXPORT_REQUIRED.issubset(headers_norm):
        has_rich = ("hs code" in headers_norm) or ("bill no." in headers_norm)
        if not has_rich and len(headers_norm) < 12 and (max_row is None or max_row < 2000):
            return True
    return False


def process_workbook(path: Path) -> list[dict[str, Any]]:
    raw_bytes = path.read_bytes()
    file_hash = hashlib.sha256(raw_bytes).hexdigest()[:16]
    wb = openpyxl.load_workbook(path, read_only=True, data_only=True)
    results = []

    # First pass: inspect headers of all sheets to detect if workbook has a full raw export sheet
    sheet_headers: dict[str, tuple[list[str] | None, int, set[str], int | None]] = {}
    workbook_has_full_raw = False
    for sheet_name in wb.sheetnames:
        ws = wb[sheet_name]
        header_row = None
        header_idx = 0
        for idx, row in enumerate(ws.iter_rows(values_only=True), start=1):
            if idx > 5:
                break
            non_empty = [clean_str(c) for c in row if clean_str(c)]
            if len(non_empty) >= 6:
                header_row = [clean_str(c) for c in row]
                header_idx = idx
                break
        norm_set = {h.lower() for h in (header_row or []) if h}
        if is_full_raw_export_schema(norm_set, ws.max_row):
            workbook_has_full_raw = True
        sheet_headers[sheet_name] = (header_row, header_idx, norm_set, ws.max_row)

    for sheet_name in wb.sheetnames:
        header_row, header_idx, norm_set, max_row = sheet_headers[sheet_name]
        if not header_row:
            continue

        if is_working_sheet(sheet_name, norm_set, max_row, workbook_has_full_raw):
            continue

        if EXPORT_REQUIRED.issubset(norm_set):
            direction = "EXPORT"
        elif IMPORT_REQUIRED.issubset(norm_set):
            direction = "IMPORT"
        else:
            continue

        norm_map = {h.lower(): i for i, h in enumerate(header_row) if h}
        ws = wb[sheet_name]
        rows_iter = ws.iter_rows(min_row=header_idx + 1, values_only=True)

        def col(row_tuple: tuple, *candidates: str) -> Any:
            for cand in candidates:
                idx = norm_map.get(cand)
                if idx is not None and idx < len(row_tuple):
                    return row_tuple[idx]
            return None

        compact_rows = []
        date_min = None
        date_max = None
        chapters_seen: set[str] = set()

        for r_idx, row_tuple in enumerate(rows_iter, start=header_idx + 1):
            if not row_tuple or all(v is None or str(v).strip() == "" for v in row_tuple):
                continue
            first_cell = clean_str(row_tuple[0]).lower()
            if first_cell in ("bill of entry date", "shipping bill date", "bill no."):
                continue
            rec_date = parse_date(col(row_tuple, "shipping bill date", "bill of entry date", "be date", "date"))
            exporter = clean_str(col(row_tuple, "exporter names", "exporter name", "supplier"))
            importer = clean_str(col(row_tuple, "importer names", "importer name", "buyer"))
            product = clean_str(col(row_tuple, "product description", "item description", "product"))
            if not exporter and not importer and not product:
                continue

            if rec_date:
                if date_min is None or rec_date < date_min:
                    date_min = rec_date
                if date_max is None or rec_date > date_max:
                    date_max = rec_date

            hs_raw = clean_str(col(row_tuple, "hs code", "hsn code", "itchs"))
            if hs_raw.endswith(".0"):
                hs_raw = hs_raw[:-2]
            ch_raw = clean_str(col(row_tuple, "chapter"))
            if ch_raw.endswith(".0"):
                ch_raw = ch_raw[:-2]
            if not ch_raw and len(hs_raw) >= 2:
                ch_raw = hs_raw[:2]
            chapter = ch_raw if ch_raw in ("29", "30") else "OTHER"
            if chapter in ("29", "30"):
                chapters_seen.add(chapter)

            qty = clean_num(col(row_tuple, "quantity"))
            unit = clean_str(col(row_tuple, "unit quantity", "unit quantity code", "uqc", "unit")).upper()
            qty_kg = normalize_unit_kg(qty, unit)
            mat_class = classify_material(product, unit)

            currency = clean_str(col(row_tuple, "currency", "invoice currency")).upper()
            unit_rate_fc = clean_num(col(row_tuple, "unit rate in fc", "unit value as per the invoice"))
            total_fc = clean_num(col(row_tuple, "total value in fc", "total value in foreign currency"))
            unit_rate_usd = clean_num(col(row_tuple, "unit rate in usd (exchange)"))
            total_usd = clean_num(col(row_tuple, "total value in usd (exchange)"))
            unit_rate_inr = clean_num(col(row_tuple, "unit rate in inr"))
            total_inr = clean_num(col(row_tuple, "fob in inr", "assessable value in inr", "cif in inr"))
            ex_rate = clean_num(col(row_tuple, "exchange rate (usd)"))
            drawback = clean_num(col(row_tuple, "drawback"))

            # Derive total FC when only Quantity + Unit Rate in FC are present (e.g. 2024-2025.xlsx Sheet1)
            if total_fc is None and qty is not None and unit_rate_fc is not None:
                total_fc = round(qty * unit_rate_fc, 4)

            # Derive USD/INR totals & unit rates when exchange columns are absent
            if currency == "USD":
                if unit_rate_usd is None and unit_rate_fc is not None:
                    unit_rate_usd = unit_rate_fc
                if total_usd is None and total_fc is not None:
                    total_usd = total_fc
                if (
                    unit in ("GMS", "GM", "G")
                    and unit_rate_usd is not None
                    and qty_kg
                    and total_usd is not None
                    and col(row_tuple, "unit rate in usd (exchange)") is None
                ):
                    unit_rate_usd = round(total_usd / qty_kg, 4)
            elif currency == "INR":
                if unit_rate_inr is None and unit_rate_fc is not None:
                    unit_rate_inr = unit_rate_fc
                if total_inr is None and total_fc is not None:
                    total_inr = total_fc

            partner_country = clean_str(col(row_tuple, "foreign country", "origin country")).upper()
            region = clean_str(col(row_tuple, "region")).upper()
            bill_no = clean_str(col(row_tuple, "bill no.", "bill of entry no."))
            exp_addr = clean_str(col(row_tuple, "exporter address & state", "exporter address"))
            imp_addr = clean_str(col(row_tuple, "importer address"))
            ind_port = clean_str(col(row_tuple, "indian port", "party", "port of loading")).upper()
            for_port = clean_str(col(row_tuple, "foreign port")).upper()
            mode = clean_str(col(row_tuple, "mode")).upper()
            cha_name = clean_str(col(row_tuple, "cha_name"))
            invoice_no = clean_str(col(row_tuple, "invoice no."))

            compact_rows.append([
                r_idx,
                rec_date,
                bill_no,
                hs_raw,
                chapter,
                product,
                mat_class,
                exporter,
                exp_addr,
                importer,
                imp_addr,
                partner_country,
                region,
                ind_port,
                for_port,
                mode,
                qty,
                unit,
                qty_kg,
                currency,
                unit_rate_fc,
                total_fc,
                unit_rate_usd,
                total_usd,
                unit_rate_inr,
                total_inr,
                ex_rate,
                drawback,
                cha_name,
                invoice_no,
            ])

        if not compact_rows:
            continue

        sheet_chapter = next(iter(chapters_seen)) if len(chapters_seen) == 1 else ("29" if "29" in chapters_seen else "OTHER")
        results.append({
            "meta": {
                "id": f"{file_hash}:{sheet_name.strip()}",
                "fileName": path.name,
                "sheetName": sheet_name.strip(),
                "fingerprint": f"{file_hash}:{sheet_name.strip()}:{len(compact_rows)}",
                "direction": direction,
                "chapter": sheet_chapter,
                "rows": len(compact_rows),
                "dateMin": date_min,
                "dateMax": date_max,
                "importedAt": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
                "sourceType": "snapshot",
                "warnings": [],
            },
            "rows": compact_rows,
        })

    wb.close()
    return results


def main() -> None:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    if hasattr(sys.stderr, "reconfigure"):
        sys.stderr.reconfigure(encoding="utf-8", errors="replace")
    if len(sys.argv) < 2:
        raise ValueError("Usage: pack_workbooks.py <file1.xlsx> [file2.xlsx ...]")
    if sys.stdout.isatty():
        raise RuntimeError("Refusing to write raw trade JSON to a TTY. Pipe through tools/pack.mjs.")

    all_sheets = []
    for arg in sys.argv[1:]:
        p = Path(arg)
        if not p.exists():
            raise FileNotFoundError(f"Workbook not found: {p}")
        all_sheets.extend(process_workbook(p))

    json.dump({"version": 2, "sheets": all_sheets}, sys.stdout, separators=(",", ":"), ensure_ascii=False)


if __name__ == "__main__":
    main()
