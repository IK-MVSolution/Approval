#!/usr/bin/env python3
from __future__ import annotations

import argparse
import os
import sys
from dataclasses import dataclass
from typing import Dict, Type


CURRENT_DIR = os.path.dirname(os.path.abspath(__file__))
BACKEND_ROOT = os.path.dirname(CURRENT_DIR)
if BACKEND_ROOT not in sys.path:
    sys.path.insert(0, BACKEND_ROOT)

# Avoid bootstrap side effects when importing backend app in maintenance script.
os.environ.setdefault("SKIP_DB_BOOTSTRAP", "1")

from app import app  # noqa: E402
from extensions import db  # noqa: E402
from models import (  # noqa: E402
    ImportCleanRoom,
    ImportPartDocument,
    ImportPartItem,
    InternalChangeAttachment,
    InternalChangeFollowUp,
    User,
)
from utils.image_utils import normalize_image_data_url  # noqa: E402


@dataclass(frozen=True)
class FieldRule:
    model: Type
    field: str
    max_width: int | None = None
    max_height: int | None = None


FIELD_RULES: list[FieldRule] = [
    # User signatures
    FieldRule(User, "signature_image", 600, 180),
    # Cleanroom
    FieldRule(ImportCleanRoom, "photo", 1600, 1600),
    FieldRule(ImportCleanRoom, "sign_requester", 600, 180),
    FieldRule(ImportCleanRoom, "sign_chief", 600, 180),
    FieldRule(ImportCleanRoom, "sign_mgr", 600, 180),
    FieldRule(ImportCleanRoom, "sign_qa_staff", 600, 180),
    FieldRule(ImportCleanRoom, "sign_qa_mgr", 600, 180),
    # Import Part
    FieldRule(ImportPartDocument, "photo", 1600, 1600),
    FieldRule(ImportPartDocument, "msds_file", 1600, 1600),
    FieldRule(ImportPartDocument, "lab_file", 1600, 1600),
    FieldRule(ImportPartDocument, "sign_requester", 600, 180),
    FieldRule(ImportPartDocument, "sign_chief", 600, 180),
    FieldRule(ImportPartDocument, "sign_mgr", 600, 180),
    FieldRule(ImportPartDocument, "sign_lab", 600, 180),
    FieldRule(ImportPartDocument, "sign_qa_head", 600, 180),
    FieldRule(ImportPartDocument, "sign_qa_mgr", 600, 180),
    FieldRule(ImportPartItem, "photo", 1600, 1600),
    FieldRule(ImportPartItem, "msds_file", 1600, 1600),
    FieldRule(ImportPartItem, "lab_file", 1600, 1600),
    # Internal Change attachments/evidence
    FieldRule(InternalChangeAttachment, "file_path", 2000, 2000),
    FieldRule(InternalChangeFollowUp, "evidence_file_path", 2000, 2000),
]


def _is_data_url(value: object) -> bool:
    return isinstance(value, str) and value.startswith("data:")


def _convert(value: str, rule: FieldRule) -> str:
    return normalize_image_data_url(
        value,
        max_width=rule.max_width,
        max_height=rule.max_height,
    ) or value


def run(*, apply: bool, limit_per_field: int | None) -> int:
    total_scanned = 0
    total_candidates = 0
    total_changed = 0
    per_field_changes: Dict[str, int] = {}

    with app.app_context():
        for rule in FIELD_RULES:
            label = f"{rule.model.__name__}.{rule.field}"
            query = rule.model.query
            if limit_per_field and limit_per_field > 0:
                query = query.limit(limit_per_field)

            field_scanned = 0
            field_candidates = 0
            field_changed = 0
            pending_since_commit = 0

            for row in query.yield_per(200):
                field_scanned += 1
                total_scanned += 1

                current = getattr(row, rule.field, None)
                if not _is_data_url(current):
                    continue
                field_candidates += 1
                total_candidates += 1

                converted = _convert(current, rule)
                if not (isinstance(converted, str) and converted.startswith("/uploads/")):
                    continue

                field_changed += 1
                total_changed += 1
                if apply:
                    setattr(row, rule.field, converted)
                    pending_since_commit += 1
                    if pending_since_commit >= 200:
                        db.session.commit()
                        pending_since_commit = 0

            if apply and pending_since_commit > 0:
                db.session.commit()

            per_field_changes[label] = field_changed
            print(
                f"[{label}] scanned={field_scanned} candidates={field_candidates} "
                f"converted={field_changed} mode={'APPLY' if apply else 'DRY-RUN'}"
            )

        if not apply:
            db.session.rollback()

    print("\n=== Summary ===")
    print(f"scanned={total_scanned}")
    print(f"candidates(data:*)= {total_candidates}")
    print(f"convertible_to_upload_path= {total_changed}")
    print(f"mode={'APPLY' if apply else 'DRY-RUN'}")
    if total_changed > 0 and not apply:
        print("Use --apply to persist changes.")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Migrate data URLs in DB fields into /uploads/* paths."
    )
    parser.add_argument(
        "--apply",
        action="store_true",
        help="Persist converted paths into database. Default is dry-run.",
    )
    parser.add_argument(
        "--limit-per-field",
        type=int,
        default=0,
        help="Optional max rows to scan per field (for testing).",
    )
    args = parser.parse_args()
    limit = args.limit_per_field if args.limit_per_field > 0 else None
    return run(apply=args.apply, limit_per_field=limit)


if __name__ == "__main__":
    raise SystemExit(main())
