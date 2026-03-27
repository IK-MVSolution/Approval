#!/usr/bin/env python3
from __future__ import annotations

import argparse
import json
import os
import sys
from pathlib import Path


CURRENT_DIR = os.path.dirname(os.path.abspath(__file__))
BACKEND_ROOT = os.path.dirname(CURRENT_DIR)
PROJECT_ROOT = os.path.dirname(BACKEND_ROOT)
if BACKEND_ROOT not in sys.path:
    sys.path.insert(0, BACKEND_ROOT)

# Keep maintenance script focused on its own import work.
os.environ.setdefault("SKIP_DB_BOOTSTRAP", "1")

from app import app  # noqa: E402
from extensions import db  # noqa: E402
from models import MeasurementParameterMaster  # noqa: E402
from routes.measurement import _ensure_measurement_schema  # noqa: E402


DEFAULT_SOURCE = Path(PROJECT_ROOT) / "docs" / "MFG2_MEASUREMENT_MASTER_DRAFT_SEED_V2_FROM_CUSTOMER_FILE.json"


def _parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Import MFG2 measurement master seed into database.")
    parser.add_argument(
        "--source",
        default=str(DEFAULT_SOURCE),
        help="Path to draft seed JSON file.",
    )
    parser.add_argument(
        "--include-conflicts",
        action="store_true",
        help="Import rows for model families listed in payload conflicts.",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Preview changes without writing to the database.",
    )
    return parser.parse_args()


def _load_payload(path: Path) -> dict:
    with path.open(encoding="utf-8") as handle:
        payload = json.load(handle)
    if not isinstance(payload, dict):
        raise ValueError("Seed payload must be a JSON object.")
    rows = payload.get("rows")
    if not isinstance(rows, list):
        raise ValueError("Seed payload must contain rows[].")
    return payload


def run(*, source_path: Path, include_conflicts: bool, dry_run: bool) -> int:
    payload = _load_payload(source_path)
    rows = payload.get("rows") or []
    conflicts = payload.get("conflicts") or []
    conflict_models = {
        str(item.get("modelFamily") or "").strip()
        for item in conflicts
        if str(item.get("modelFamily") or "").strip()
    }

    created = 0
    updated = 0
    skipped = 0

    with app.app_context():
        _ensure_measurement_schema()

        for row in rows:
            model_family = str(row.get("modelFamily") or "").strip()
            if conflict_models and model_family in conflict_models and not include_conflicts:
                skipped += 1
                continue

            lookup = {
                "plant": str(row.get("plant") or "MFG2").strip().upper(),
                "model_family": model_family,
                "zone_code": str(row.get("zoneCode") or "").strip().upper(),
                "parameter_code": str(row.get("parameterCode") or "").strip().upper(),
            }
            if not lookup["model_family"] or not lookup["zone_code"] or not lookup["parameter_code"]:
                skipped += 1
                continue

            record = MeasurementParameterMaster.query.filter_by(**lookup).first()
            values = {
                "zone_label": str(row.get("zoneLabel") or "").strip() or None,
                "parameter_name": str(row.get("parameterName") or "").strip(),
                "sort_order": int(row.get("sortOrder") or 100),
                "active": bool(row.get("active", True)),
                "requires_special_detail": bool(row.get("requiresSpecialDetail", False)),
                "default_unit": str(row.get("defaultUnit") or "pcs").strip() or "pcs",
                "default_qty": row.get("defaultQty"),
                "require_remark": bool(row.get("requireRemark", False)),
                "source_file": str(row.get("sourceFile") or "").strip() or source_path.name,
                "note": str(row.get("note") or "").strip() or None,
            }

            if record is None:
                record = MeasurementParameterMaster(**lookup, **values)
                db.session.add(record)
                created += 1
                continue

            changed = False
            for field_name, value in values.items():
                if getattr(record, field_name) != value:
                    setattr(record, field_name, value)
                    changed = True
            if changed:
                updated += 1

        if dry_run:
            db.session.rollback()
        else:
            db.session.commit()

    print(
        json.dumps(
            {
                "source": str(source_path),
                "dryRun": dry_run,
                "includeConflicts": include_conflicts,
                "conflictModels": sorted(conflict_models),
                "created": created,
                "updated": updated,
                "skipped": skipped,
                "importedRows": created + updated,
            },
            ensure_ascii=False,
            indent=2,
        )
    )
    return 0


def main() -> int:
    args = _parse_args()
    return run(
        source_path=Path(args.source).expanduser().resolve(),
        include_conflicts=bool(args.include_conflicts),
        dry_run=bool(args.dry_run),
    )


if __name__ == "__main__":
    raise SystemExit(main())
