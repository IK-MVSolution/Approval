from __future__ import annotations

import argparse
import json
import re
from pathlib import Path

from openpyxl import load_workbook


ROOT = Path(__file__).resolve().parents[2]
DEFAULT_FORMULA_JSON = ROOT / "backend" / "data" / "measurement" / "mfg2_normal_formula.json"
DEFAULT_LOT_CATALOG_JSON = ROOT / "backend" / "data" / "measurement" / "lot_pattern_catalog.json"


def normalize_model_family(value: str | None) -> str:
    text = str(value or "").strip().lower()
    if text.startswith("trident 4"):
        return "Trident 4.x.x"
    if text.startswith("trident 3"):
        return "Trident 3.x.x"
    if "kagra" in text:
        return "KAGRA"
    if "ranseur" in text:
        return "Ranseur"
    if "pine" in text:
        return "Pine"
    if "lithium" in text:
        return "Lithium"
    if "iris" in text or "irish" in text:
        return "Iris"
    return str(value or "").strip()


def normalize_lot_type(value: str | None) -> str:
    text = str(value or "").strip().lower()
    if "4" in text and "9" not in text:
        return "LOT_4"
    if "9" in text and "4" not in text:
        return "LOT_9"
    return ""


def normalize_text(value: str | None) -> str:
    text = str(value or "").strip().lower()
    text = text.replace("ass'y", "assy")
    text = text.replace("centriod", "centroid")
    text = text.replace("shere", "shear")
    text = text.replace("rasonance", "resonance")
    text = text.replace("re work", "rework")
    text = text.replace("back nugget", "backnugget")
    text = re.sub(r"[^a-z0-9]+", "", text)
    return text


def build_qty_maps(data_workbook: Path) -> tuple[dict[tuple, int], dict[tuple, int]]:
    wb = load_workbook(data_workbook, data_only=True)
    exact_map: dict[tuple, set[int]] = {}
    loose_map: dict[tuple, set[int]] = {}

    sheets = ["Iris data", "Lithium data", "PINE data", "Ranseur", "Trident 3.x.x", "Trident 4.x.x", "Kagra"]
    for sheet_name in sheets:
        ws = wb[sheet_name]
        family = normalize_model_family(sheet_name)
        for row_index in range(2, ws.max_row + 1):
            detail = str(ws.cell(row_index, 4).value or "").strip().lower()
            if detail != "normal":
                continue
            zone_code = str(ws.cell(row_index, 3).value or "").strip().upper()
            lot_type = normalize_lot_type(ws.cell(row_index, 5).value)
            process_code = str(ws.cell(row_index, 6).value or "").strip()
            parameter_name = str(ws.cell(row_index, 7).value or "").strip()
            qty_raw = ws.cell(row_index, 8).value
            try:
                qty = int(qty_raw)
            except (TypeError, ValueError):
                continue

            exact_key = (family, zone_code, lot_type, normalize_text(process_code), normalize_text(parameter_name))
            loose_key = (family, zone_code, normalize_text(process_code), normalize_text(parameter_name))
            exact_map.setdefault(exact_key, set()).add(qty)
            loose_map.setdefault(loose_key, set()).add(qty)

    resolved_exact = {key: sorted(values)[0] for key, values in exact_map.items() if len(values) == 1}
    resolved_loose = {key: sorted(values)[0] for key, values in loose_map.items() if len(values) == 1}
    return resolved_exact, resolved_loose


def manual_qty_overrides() -> dict[tuple[str, str, str, str], int]:
    return {
        ("KAGRA", "CLA", "CLA", "AG Height+Solder Stamping Height"): 10,
        ("KAGRA", "CLA", "CLA", "Solder Stamping Height"): 10,
        ("KAGRA", "DSA", "DSA", "LASER Texture Location"): 14,
        ("KAGRA", "DSA", "DSA", "DRV Height"): 14,
        ("KAGRA", "DSA", "DSA", "NCA Thickness"): 14,
        ("KAGRA", "SUS", "LBF", "Tab Ra"): 28,
        ("KAGRA", "SUS", "LBF", "DP Ra"): 28,
        ("KAGRA", "SUS", "LASER", "3D+2D All Spec"): 14,
        ("KAGRA", "SUS", "LASER", "3D All Spec"): 14,
        ("KAGRA", "SUS", "FXF", "3D All Spec"): 5,
        ("KAGRA", "SUS", "ADJ./FPP", "Assy All Spec + Max Height + Re work by GL/PR"): 14,
        ("KAGRA", "SUS", "ADJ./FPP", "mPZT, uPZT, Flutter, Stroke"): 10,
    }


def enrich_formula_json(formula_json_path: Path, data_workbook: Path) -> None:
    payload = json.loads(formula_json_path.read_text(encoding="utf-8"))
    items = payload.get("items") or []
    exact_map, loose_map = build_qty_maps(data_workbook)
    overrides = manual_qty_overrides()

    for row in items:
        family = str(row.get("modelFamily") or "").strip()
        zone_code = str(row.get("zoneCode") or "").strip().upper()
        process_code = str(row.get("processCode") or "").strip()
        parameter_name = str(row.get("measurementParameter") or "").strip()

        default_qty = None
        qty_source = ""

        candidate_lot_types = []
        if row.get("lot4"):
            candidate_lot_types.append("LOT_4")
        if row.get("lot9"):
            candidate_lot_types.append("LOT_9")

        for lot_type in candidate_lot_types:
            key = (family, zone_code, lot_type, normalize_text(process_code), normalize_text(parameter_name))
            if key in exact_map:
                default_qty = exact_map[key]
                qty_source = "exact"
                break

        if default_qty is None:
            loose_key = (family, zone_code, normalize_text(process_code), normalize_text(parameter_name))
            if loose_key in loose_map:
                default_qty = loose_map[loose_key]
                qty_source = "loose"

        if default_qty is None:
            override_key = (family, zone_code, process_code, parameter_name)
            if override_key in overrides:
                default_qty = overrides[override_key]
                qty_source = "manual_override"

        row["defaultQty"] = int(default_qty) if default_qty is not None else 1
        row["defaultUnit"] = "pcs"
        row["qtySource"] = qty_source or "fallback_1"
        row["qtyWorkbook"] = data_workbook.name

    formula_json_path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def build_lot_catalog_json(data_workbook: Path, target_path: Path) -> None:
    wb = load_workbook(data_workbook, data_only=True)
    families: dict[str, dict] = {}

    for sheet_name in wb.sheetnames:
        if "Digit lot" not in sheet_name:
            continue
        family = normalize_model_family(sheet_name.replace("Digit lot", "").strip(" ()"))
        customer_type = "WD" if "WD" in sheet_name.upper() or family == "KAGRA" else "SGT"
        codes = []
        ws = wb[sheet_name]
        for row_index in range(2, ws.max_row + 1):
            code = ws.cell(row_index, 1).value
            model = ws.cell(row_index, 2).value
            if code in (None, ""):
                continue
            codes.append({"code": str(code).strip().upper(), "model": str(model or "").strip()})

        if not codes:
            continue
        families[family.upper()] = {
            "modelFamily": family,
            "customerType": customer_type,
            "digitCodes": sorted({entry["code"] for entry in codes}),
            "entries": codes,
        }

    payload = {
        "sourceWorkbook": str(data_workbook),
        "families": families,
    }
    target_path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def main() -> None:
    parser = argparse.ArgumentParser(description="Build measurement reference data from customer workbooks.")
    parser.add_argument(
        "--data-workbook",
        default="/Users/ik/Downloads/ข้อที่ 1 Data sample + digit lot.xlsx",
        help="Workbook that contains Digit lot sheets and qty source tables.",
    )
    parser.add_argument(
        "--formula-json",
        default=str(DEFAULT_FORMULA_JSON),
        help="Existing formula JSON to enrich with qty defaults.",
    )
    parser.add_argument(
        "--lot-catalog-json",
        default=str(DEFAULT_LOT_CATALOG_JSON),
        help="Target JSON path for lot pattern catalog.",
    )
    args = parser.parse_args()

    data_workbook = Path(args.data_workbook)
    formula_json = Path(args.formula_json)
    lot_catalog_json = Path(args.lot_catalog_json)

    if not data_workbook.exists():
        raise SystemExit(f"Data workbook not found: {data_workbook}")
    if not formula_json.exists():
        raise SystemExit(f"Formula JSON not found: {formula_json}")

    enrich_formula_json(formula_json, data_workbook)
    build_lot_catalog_json(data_workbook, lot_catalog_json)

    print(f"Updated formula JSON: {formula_json}")
    print(f"Built lot catalog JSON: {lot_catalog_json}")


if __name__ == "__main__":
    main()
