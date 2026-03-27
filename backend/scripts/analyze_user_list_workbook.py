#!/usr/bin/env python3
from __future__ import annotations

import argparse
import json
from collections import Counter, defaultdict
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Any

from openpyxl import load_workbook


HEADER_ALIASES = {
    "no.": "no",
    "no": "no",
    "employeeid": "employee_id",
    "empid": "employee_id",
    "fullname": "full_name",
    "name": "full_name",
    "section": "section",
    "position": "position",
    "roleinsystem": "role_in_system",
    "systemrole": "role_in_system",
    "role": "role_in_system",
    "responsibility": "responsibility",
    "e-mail": "email",
    "email": "email",
    "mail": "email",
    "remark": "remark",
}

REQUIRED_HEADERS = {"full_name", "role_in_system", "email"}
FLOW_KEY_BY_SHEET = {
    "Measurement": "measurement",
    "Withdraw Material": "material-withdraw",
    "Adhesive": "adhesive",
    "Nozzle": "nozzle",
    "Import Part": "import-cleanroom",
    "Internal Change": "internal-change",
    "New Prototype": "prototype",
}


def normalize_header(value: Any) -> str:
    text = str(value or "").strip().lower().replace("_", "").replace(" ", "")
    return HEADER_ALIASES.get(text, "")


def normalize_import_role(value: Any) -> str:
    role = str(value or "").strip().lower()
    if role in {"requester", "requestor", "requster"}:
        return "requester"
    if role == "approver":
        return "approver"
    if role == "reviewer":
        return "reviewer"
    return ""


@dataclass
class SheetSummary:
    sheet_name: str
    flow_key: str | None
    total_rows: int
    missing_employee_id: int
    missing_email: int
    distinct_emails: int
    import_supported_rows: int
    unsupported_role_rows: int
    raw_role_counts: dict[str, int]
    normalized_role_counts: dict[str, int]
    unsupported_roles: dict[str, int]
    responsibility_counts: dict[str, int]


@dataclass
class WorkbookSummary:
    source_path: str
    sheet_count: int
    total_rows: int
    unique_emails: int
    multi_flow_unique_emails: int
    multi_flow_examples: list[dict[str, Any]]
    sheets: list[SheetSummary]


def iter_workbook_rows(path: Path) -> WorkbookSummary:
    workbook = load_workbook(path, read_only=True, data_only=True)
    email_to_sheets: dict[str, set[str]] = defaultdict(set)
    sheet_summaries: list[SheetSummary] = []
    total_rows = 0

    for sheet in workbook.worksheets:
        header_row_index = None
        header_map: dict[int, str] = {}

        max_scan = min(sheet.max_row or 0, 20)
        for row_idx in range(1, max_scan + 1):
            cells = [sheet.cell(row=row_idx, column=col_idx).value for col_idx in range(1, (sheet.max_column or 0) + 1)]
            candidate_map: dict[int, str] = {}
            for column_index, cell in enumerate(cells, start=1):
                normalized = normalize_header(cell)
                if normalized:
                    candidate_map[column_index] = normalized
            if REQUIRED_HEADERS.issubset(set(candidate_map.values())):
                header_row_index = row_idx
                header_map = candidate_map
                break

        if not header_row_index:
            continue

        raw_role_counts: Counter[str] = Counter()
        normalized_role_counts: Counter[str] = Counter()
        unsupported_roles: Counter[str] = Counter()
        responsibility_counts: Counter[str] = Counter()
        missing_employee_id = 0
        missing_email = 0
        supported_rows = 0
        unsupported_rows = 0
        distinct_emails: set[str] = set()
        sheet_rows = 0

        for row_idx in range(header_row_index + 1, (sheet.max_row or 0) + 1):
            row_payload: dict[str, Any] = {}
            for col_index, field in header_map.items():
                row_payload[field] = sheet.cell(row=row_idx, column=col_index).value

            if not any(str(value or "").strip() for value in row_payload.values()):
                continue

            sheet_rows += 1
            total_rows += 1

            employee_id = str(row_payload.get("employee_id") or "").strip()
            email = str(row_payload.get("email") or "").strip().lower()
            raw_role = str(row_payload.get("role_in_system") or "").strip()
            normalized_role = normalize_import_role(raw_role)
            responsibility = str(row_payload.get("responsibility") or "").strip()

            if not employee_id:
                missing_employee_id += 1
            if not email:
                missing_email += 1
            else:
                distinct_emails.add(email)
                email_to_sheets[email].add(sheet.title)

            raw_role_counts[raw_role or "(blank)"] += 1
            if responsibility:
                responsibility_counts[responsibility] += 1
            if normalized_role:
                normalized_role_counts[normalized_role] += 1
                supported_rows += 1
            else:
                unsupported_roles[raw_role or "(blank)"] += 1
                unsupported_rows += 1

        sheet_summaries.append(
            SheetSummary(
                sheet_name=sheet.title,
                flow_key=FLOW_KEY_BY_SHEET.get(sheet.title),
                total_rows=sheet_rows,
                missing_employee_id=missing_employee_id,
                missing_email=missing_email,
                distinct_emails=len(distinct_emails),
                import_supported_rows=supported_rows,
                unsupported_role_rows=unsupported_rows,
                raw_role_counts=dict(raw_role_counts),
                normalized_role_counts=dict(normalized_role_counts),
                unsupported_roles=dict(unsupported_roles),
                responsibility_counts=dict(responsibility_counts),
            )
        )

    multi_flow = [
        {"email": email, "sheets": sorted(sheets)}
        for email, sheets in email_to_sheets.items()
        if len(sheets) > 1
    ]
    multi_flow.sort(key=lambda item: (-len(item["sheets"]), item["email"]))

    return WorkbookSummary(
        source_path=str(path),
        sheet_count=len(sheet_summaries),
        total_rows=total_rows,
        unique_emails=len(email_to_sheets),
        multi_flow_unique_emails=len(multi_flow),
        multi_flow_examples=multi_flow[:20],
        sheets=sheet_summaries,
    )


def render_text(summary: WorkbookSummary) -> str:
    lines = [
        f"Source: {summary.source_path}",
        f"Sheets analyzed: {summary.sheet_count}",
        f"Total rows: {summary.total_rows}",
        f"Unique emails: {summary.unique_emails}",
        f"Users in multiple sheets: {summary.multi_flow_unique_emails}",
        "",
        "Per sheet:",
    ]

    for sheet in summary.sheets:
        lines.append(
            (
                f"- {sheet.sheet_name}"
                f" (flow={sheet.flow_key or 'unknown'}):"
                f" rows={sheet.total_rows},"
                f" distinct_emails={sheet.distinct_emails},"
                f" missing_employee_id={sheet.missing_employee_id},"
                f" missing_email={sheet.missing_email},"
                f" import_supported_rows={sheet.import_supported_rows},"
                f" unsupported_role_rows={sheet.unsupported_role_rows}"
            )
        )
        lines.append(f"  raw roles: {json.dumps(sheet.raw_role_counts, ensure_ascii=False)}")
        if sheet.unsupported_roles:
            lines.append(f"  unsupported roles: {json.dumps(sheet.unsupported_roles, ensure_ascii=False)}")

    if summary.multi_flow_examples:
        lines.append("")
        lines.append("Multi-flow examples:")
        for item in summary.multi_flow_examples:
            lines.append(f"- {item['email']}: {', '.join(item['sheets'])}")

    return "\n".join(lines)


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Analyze customer user-list workbook across multiple flow sheets."
    )
    parser.add_argument("xlsx_path", help="Path to the workbook (.xlsx)")
    parser.add_argument(
        "--format",
        choices=("text", "json"),
        default="text",
        help="Output format. Default: text",
    )
    args = parser.parse_args()

    workbook_path = Path(args.xlsx_path).expanduser().resolve()
    summary = iter_workbook_rows(workbook_path)
    if args.format == "json":
        print(json.dumps(asdict(summary), ensure_ascii=False, indent=2))
    else:
        print(render_text(summary))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
