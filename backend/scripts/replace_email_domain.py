#!/usr/bin/env python3
"""
Replace one email domain with another across PostgreSQL tables.

Uses DATABASE_URL from the environment (same as the Flask app).

Usage:
  cd backend && DATABASE_URL=... python scripts/replace_email_domain.py --dry-run
  cd backend && DATABASE_URL=... python scripts/replace_email_domain.py
"""
from __future__ import annotations

import argparse
import os
import sys

CURRENT_DIR = os.path.dirname(os.path.abspath(__file__))
BACKEND_ROOT = os.path.dirname(CURRENT_DIR)
if BACKEND_ROOT not in sys.path:
    sys.path.insert(0, BACKEND_ROOT)

os.environ.setdefault("SKIP_DB_BOOTSTRAP", "1")

from sqlalchemy import text  # noqa: E402

from app import app  # noqa: E402
from extensions import db  # noqa: E402

OLD_DOMAIN = os.getenv("OLD_EMAIL_DOMAIN", "old.company.com")
NEW_DOMAIN = os.getenv("NEW_EMAIL_DOMAIN", "new.company.com")

# (table, column) — varchar / text fields that may hold email addresses or JSON containing them.
COLUMN_UPDATES: list[tuple[str, str]] = [
    ("users", "email"),
    ("users", "aad_upn"),
    ("import_cleanroom", "requester_email"),
    ("import_part_documents", "requester_email"),
    ("import_part_documents", "chief_email"),
    ("import_part_documents", "manager_email"),
    ("import_part_documents", "related_ack_email"),
    ("import_part_documents", "qa_reviewer_email"),
    ("import_part_documents", "qa_chief_email"),
    ("import_part_documents", "qa_mgr_email"),
    ("import_part_related_acks", "recipient_email"),
    ("import_part_related_acks", "acknowledged_by_email"),
    ("material_flow_documents", "requester_email"),
    ("internal_change_requests", "requester_email"),
    ("internal_change_approvals", "assignee_email"),
    ("measurement_requests", "requester_email"),
    ("measurement_request_history", "actor_email"),
    ("notifications", "user_email"),
    ("email_approval_tokens", "actor_email"),
    ("audit_logs", "actor_email"),
    ("push_subscriptions", "user_email"),
    # JSON / long text that may embed emails (internal change, audit metadata)
    ("audit_logs", "extra_data"),
    ("audit_logs", "description"),
    ("internal_change_requests", "control_items"),
    ("internal_change_requests", "implemented_processes"),
    ("internal_change_requests", "jnhk_conditions"),
    ("internal_change_requests", "route_plan"),
    ("internal_change_requests", "part1_concerned_sections"),
    ("internal_change_requests", "part1_review_rows"),
    ("internal_change_requests", "part2_review_rows"),
    ("internal_change_requests", "part3_signoff_matrix"),
    ("internal_change_requests", "part4_closure_signoff"),
    ("internal_change_requests", "customer_form_meta"),
    ("internal_change_requests", "internal_evaluation"),
    ("measurement_requests", "measurement_parameters"),
    ("measurement_requests", "tp_transfer_data"),
]


def _count_where_domain(table: str, column: str) -> int:
    q = text(
        f"""
        SELECT COUNT(*) FROM {table}
        WHERE {column} IS NOT NULL
          AND {column}::text ILIKE :sub
        """
    )
    row = db.session.execute(q, {"sub": f"%{OLD_DOMAIN}%"}).fetchone()
    return int(row[0]) if row else 0


def _apply_replace(table: str, column: str) -> int:
    q = text(
        f"""
        UPDATE {table}
        SET {column} = regexp_replace({column}::text, :old_esc, :new, 'gi')
        WHERE {column} IS NOT NULL
          AND {column}::text ILIKE :sub
        """
    )
    result = db.session.execute(
        q,
        {
            "old_esc": OLD_DOMAIN.replace(".", r"."),
            "new": NEW_DOMAIN,
            "sub": f"%{OLD_DOMAIN}%",
        },
    )
    return result.rowcount or 0


def main() -> None:
    parser = argparse.ArgumentParser(description="Replace email domain in DB columns.")
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Show row counts only; do not update.",
    )
    args = parser.parse_args()

    with app.app_context():
        total_rows = 0
        for table, column in COLUMN_UPDATES:
            n = _count_where_domain(table, column)
            if n:
                print(f"  {table}.{column}: {n} row(s) match")
            total_rows += n

        if args.dry_run:
            print(f"\nDry run: {total_rows} cell(s) would be updated (may count same row in multiple columns).")
            return

        if total_rows == 0:
            print("No matching values; nothing to do.")
            return

        updated_cells = 0
        for table, column in COLUMN_UPDATES:
            n = _apply_replace(table, column)
            if n:
                print(f"  {table}.{column}: updated {n} row(s)")
            updated_cells += n

        db.session.commit()
        print(f"\nDone. Total UPDATE rowcount sum: {updated_cells}")


if __name__ == "__main__":
    main()
