from __future__ import annotations

from collections import defaultdict
from datetime import date, datetime
from zoneinfo import ZoneInfo
import html
import json
import os
import uuid
from threading import Thread
from typing import Dict, Iterable, List, Optional, Set, Tuple

from flask import Blueprint, jsonify, request, send_file, current_app
from io import BytesIO

from extensions import db
from models import (
    Notification,
    PrototypeAction,
    PrototypeCheckItem,
    PrototypeDocument,
    PrototypeSignature,
    User,
)
from utils.audit import record_audit_log
from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from sqlalchemy import func, or_
from utils.email_utils import schedule_email_notification
from utils.runtime_urls import default_frontend_base_url
from modules.prototype import PrototypeService, PrototypeServiceError
from modules.prototype.workflow_handlers import (
    handle_acknowledge_stage,
    handle_update_stage,
)
from observability import report_health_status

prototype_bp = Blueprint("prototype", __name__)
prototype_service = PrototypeService()


@prototype_bp.errorhandler(PrototypeServiceError)
def handle_prototype_service_error(error: PrototypeServiceError):
    return jsonify({"status": "error", "message": str(error)}), 500

ADMIN_ROLES = prototype_service.ADMIN_ROLES
CORE_EDITOR_ROLES = prototype_service.CORE_EDITOR_ROLES
SUBMIT_ROLES: Set[str] = {"requester", "admin", "ifc_manager"}
COMPLETE_ROLES: Set[str] = {"admin", "ifc_manager"}
SECTION_ORDER = prototype_service.SECTION_ORDER
SIGNATURE_ROLE_RULES = prototype_service.SIGNATURE_ROLE_RULES

MANAGER_ROLE_TO_SECTION: Dict[str, str] = {
    role: section
    for role, (section, role_type) in SIGNATURE_ROLE_RULES.items()
    if role_type == "manager"
}
MANAGER_NOTIFY_ROLES: List[str] = sorted(MANAGER_ROLE_TO_SECTION.keys())

REQUESTER_STAGE_FLOW: Dict[str, Dict[str, str]] = {
    "early": {
        "expected_step": "requester_early_update",
        "status": "early",
        "ack_step": "early_acknowledge",
        "action": "requester_update_early",
        "notify_message": "Early approve updated. Managers are informed (FYI — not an approval request).",
        "skip_next_step": "requester_conditional_update",
    },
    "conditional": {
        "expected_step": "requester_conditional_update",
        "status": "conditional",
        "ack_step": "conditional_acknowledge",
        "action": "requester_update_conditional",
        "notify_message": "Conditional approve updated. Managers are informed (FYI — not an approval request).",
        "skip_next_step": "requester_done_update",
    },
    "done": {
        "expected_step": "requester_done_update",
        "status": "done",
        "ack_step": "done_acknowledge",
        "action": "requester_update_done",
        "notify_message": "Full approve updated. Managers are informed (FYI — not an approval request).",
    },
}

ACK_STEP_FLOW: Dict[str, Dict[str, str]] = {
    "early_acknowledge": {
        "stage": "early",
        "next_step": "requester_conditional_update",
        "requester_message": "All departments confirmed receipt (FYI). Please proceed to Conditional approve.",
    },
    "conditional_acknowledge": {
        "stage": "conditional",
        "next_step": "requester_done_update",
        "requester_message": "All departments confirmed receipt (FYI). Please proceed to Full approve.",
    },
    "done_acknowledge": {
        "stage": "done",
        "next_step": "completed",
        "requester_message": "All departments confirmed receipt (FYI). Prototype flow is completed.",
    },
}


def _parse_iso_date_ymd(value: str) -> Optional[date]:
    raw = str(value or "").strip()
    if len(raw) != 10 or raw[4] != "-" or raw[7] != "-":
        return None
    try:
        y, m, d = int(raw[0:4]), int(raw[5:7]), int(raw[8:10])
        return date(y, m, d)
    except Exception:
        return None


def _approve_date_error_future(approve_date: str) -> Optional[str]:
    """Customer rule: backdating allowed; future dates prohibited (Bangkok calendar day)."""
    parsed = _parse_iso_date_ymd(approve_date)
    if not parsed:
        return "approveDate must be YYYY-MM-DD"
    today_bkk = datetime.now(ZoneInfo("Asia/Bangkok")).date()
    if parsed > today_bkk:
        return "Date of approve cannot be in the future"
    return None


def _draft_doc_no() -> str:
    """Placeholder until requester submits; replaced by DEV-xx-xxxx on submit."""
    return f"DRAFT-{uuid.uuid4().hex[:32]}"


def _sample_lines_for_api(document: PrototypeDocument) -> List[Dict[str, str]]:
    raw = getattr(document, "sample_shipment_lines", None)
    if raw:
        try:
            data = json.loads(raw)
            if isinstance(data, list) and data:
                out: List[Dict[str, str]] = []
                for item in data:
                    if not isinstance(item, dict):
                        continue
                    out.append(
                        {
                            "sampleDetailsQty": str(item.get("sampleDetailsQty") or "").strip(),
                            "shipmentDate": str(item.get("shipmentDate") or "").strip(),
                        }
                    )
                if out:
                    return out
        except Exception:
            pass
    return [
        {
            "sampleDetailsQty": str(document.part_no or "").strip(),
            "shipmentDate": str(document.ecn_or_spcn_no or "").strip(),
        }
    ]


def _apply_sample_shipment_payload(document: PrototypeDocument, payload: dict) -> None:
    if "sampleShipmentLines" in payload:
        raw_lines = payload.get("sampleShipmentLines")
        if not isinstance(raw_lines, list):
            return
        lines: List[Dict[str, str]] = []
        for item in raw_lines:
            if not isinstance(item, dict):
                continue
            lines.append(
                {
                    "sampleDetailsQty": str(item.get("sampleDetailsQty") or "").strip(),
                    "shipmentDate": str(item.get("shipmentDate") or "").strip(),
                }
            )
        if not lines:
            document.sample_shipment_lines = None
            document.part_no = str(payload.get("partNo") or "").strip() or None
            document.ecn_or_spcn_no = str(payload.get("ecnOrSpcnNo") or "").strip() or None
            return
        document.sample_shipment_lines = json.dumps(lines, ensure_ascii=False)
        document.part_no = lines[0]["sampleDetailsQty"] or None
        document.ecn_or_spcn_no = lines[0]["shipmentDate"] or None
        return
    if payload.get("partNo") is not None:
        document.part_no = payload.get("partNo")
    if payload.get("ecnOrSpcnNo") is not None:
        document.ecn_or_spcn_no = payload.get("ecnOrSpcnNo")


def _generate_doc_no() -> str:
    return prototype_service.generate_doc_no()


def _normalize_role(role: Optional[str]) -> str:
    return prototype_service.normalize_role(role)


def _actor_has_signature_scope(actor_role: str) -> bool:
    return prototype_service.actor_has_signature_scope(actor_role)


def _actor_can_sign_section(actor_role: str, section_code: str, role_type: str) -> bool:
    return prototype_service.actor_can_sign_section(actor_role, section_code, role_type)


def _can_edit_core_fields(document: PrototypeDocument, actor_role: str) -> bool:
    return prototype_service.can_edit_core_fields(document, actor_role)


def _apply_check_items(document: PrototypeDocument, payload: Iterable[dict]) -> None:
    prototype_service.apply_check_items(document, payload)


def _apply_signature_updates(
    document: PrototypeDocument,
    updates: Iterable[dict],
    actor_role: str,
) -> Tuple[bool, List[str]]:
    return prototype_service.apply_signature_updates(document, updates, actor_role)


def _collect_check_items(document: PrototypeDocument, part: str, group_key: str) -> List[PrototypeCheckItem]:
    return prototype_service.collect_check_items(document, part, group_key)


def _build_excel_workbook(document: PrototypeDocument) -> BytesIO:
    wb = Workbook()
    ws = wb.active
    ws.title = "Prototype Flow"

    title_font = Font(size=14, bold=True)
    header_font = Font(bold=True)
    header_fill = PatternFill("solid", fgColor="E2F3FF")
    center_align = Alignment(horizontal="center", vertical="center")

    ws["A1"] = "New Prototype Event Control Check Sheet"
    ws["A1"].font = title_font
    ws.merge_cells(start_row=1, start_column=1, end_row=1, end_column=6)

    row = 3
    meta_pairs = [
        ("Document No.", document.doc_no, "Issue Date", document.issue_date),
        ("Customer Name", document.customer_name, "Model / Program", document.program_name),
        ("Part No.", document.part_no, "PPI No.", document.ppi_no),
        ("IFC master plan No.", document.ifc_master_plan_no, "ECN / SPCN No.", document.ecn_or_spcn_no),
        ("Line No.", document.line_no, "Status", document.status),
    ]
    for left_label, left_value, right_label, right_value in meta_pairs:
        ws.cell(row=row, column=1, value=left_label).font = header_font
        ws.cell(row=row, column=2, value=left_value or "")
        ws.cell(row=row, column=4, value=right_label).font = header_font
        ws.cell(row=row, column=5, value=right_value or "")
        row += 1

    sample_rows = _sample_lines_for_api(document)
    if len(sample_rows) > 1 or any(
        (r.get("sampleDetailsQty") or "").strip() or (r.get("shipmentDate") or "").strip() for r in sample_rows
    ):
        ws.cell(row=row, column=1, value="Sample / Shipment (all lines)").font = header_font
        ws.merge_cells(start_row=row, start_column=1, end_row=row, end_column=6)
        row += 1
        hdr = ["#", "Sample details & Qty", "", "Shipment date", "", ""]
        for col, text in enumerate(hdr, start=1):
            if col <= 4:
                c = ws.cell(row=row, column=col, value=text if col in (1, 2, 4) else "")
                c.font = header_font
                c.fill = header_fill
        row += 1
        for idx, line in enumerate(sample_rows, start=1):
            ws.cell(row=row, column=1, value=idx)
            ws.cell(row=row, column=2, value=line.get("sampleDetailsQty") or "")
            ws.cell(row=row, column=4, value=line.get("shipmentDate") or "")
            row += 1
        row += 1

    ws.cell(row=row, column=1, value="Detail of prototype").font = header_font
    ws.cell(row=row, column=2, value=document.detail or "")
    row += 2

    def write_table(title: str, items: List[PrototypeCheckItem], start_row: int) -> int:
        ws.cell(row=start_row, column=1, value=title).font = header_font
        ws.merge_cells(start_row=start_row, start_column=1, end_row=start_row, end_column=6)
        start_row += 1
        headers = ["No.", "Review items", "Plan date", "Completion date", "Responsible section", "Comments"]
        for col, text in enumerate(headers, start=1):
            cell = ws.cell(row=start_row, column=col, value=text)
            cell.font = header_font
            cell.fill = header_fill
            cell.alignment = center_align
        start_row += 1

        if items:
            for item in items:
                ws.cell(row=start_row, column=1, value=item.item_no or "")
                ws.cell(row=start_row, column=2, value=item.review_item or "")
                ws.cell(row=start_row, column=3, value=item.planned_date or "")
                ws.cell(row=start_row, column=4, value=item.completion_date or "")
                ws.cell(row=start_row, column=5, value=item.responsible_section or "")
                ws.cell(row=start_row, column=6, value=item.comments or "")
                start_row += 1
        else:
            ws.cell(row=start_row, column=1, value="(no data)")
            start_row += 1

        return start_row + 1

    row = write_table(
        "Part 2 : Line setup checklist",
        _collect_check_items(document, "part2", "line_setup"),
        row,
    )
    row = write_table(
        "Part 2 : 1,500 sets build checklist",
        _collect_check_items(document, "part2", "pilot_1500"),
        row,
    )
    row = write_table(
        "Part 3 : Transfer to MP checklist",
        _collect_check_items(document, "part3", "pre_mp"),
        row,
    )

    ws.cell(row=row, column=1, value="Concern flag").font = header_font
    ws.cell(row=row, column=2, value="Yes" if document.concern_flag else "No")
    row += 1
    ws.cell(row=row, column=1, value="Concern note").font = header_font
    ws.cell(row=row, column=2, value=document.concern_note or "")
    row += 2

    ws.cell(row=row, column=1, value="Department notification / receipt (FYI)").font = header_font
    ws.merge_cells(start_row=row, start_column=1, end_row=row, end_column=6)
    row += 1

    signature_headers = ["Section", "Manager Name", "Manager Date", "Coordinator Name", "Coordinator Date", "Remark"]
    for col, text in enumerate(signature_headers, start=1):
        cell = ws.cell(row=row, column=col, value=text)
        cell.font = header_font
        cell.fill = header_fill
        cell.alignment = center_align
    row += 1

    signature_map: Dict[str, Dict[str, Dict[str, str]]] = defaultdict(
        lambda: {"manager": {"name": "", "date": "", "remark": ""}, "coordinator": {"name": "", "date": "", "remark": ""}}
    )
    for sig in document.signatures:
        section = (sig.section_code or "").upper()
        if not section:
            continue
        role_type = sig.role_type or "manager"
        bucket = signature_map[section].get(role_type)
        if bucket is None:
            bucket = {"name": "", "date": "", "remark": ""}
            signature_map[section][role_type] = bucket
        bucket["name"] = sig.signer_name or ""
        bucket["date"] = sig.signed_at or ""
        bucket["remark"] = sig.remark or ""

    for section_code in SECTION_ORDER:
        info = signature_map.get(section_code, {})
        manager = info.get("manager", {})
        coordinator = info.get("coordinator", {})
        ws.cell(row=row, column=1, value=section_code)
        ws.cell(row=row, column=2, value=manager.get("name", ""))
        ws.cell(row=row, column=3, value=manager.get("date", ""))
        ws.cell(row=row, column=4, value=coordinator.get("name", ""))
        ws.cell(row=row, column=5, value=coordinator.get("date", ""))
        remark_texts = []
        if manager.get("remark"):
            remark_texts.append(f"Mgr: {manager['remark']}")
        if coordinator.get("remark"):
            remark_texts.append(f"Coord: {coordinator['remark']}")
        ws.cell(row=row, column=6, value=" | ".join(remark_texts))
        row += 1

    ws.cell(row=row + 1, column=1, value="Exported at").font = header_font
    ws.cell(row=row + 1, column=2, value=datetime.utcnow().strftime("%Y-%m-%d %H:%M UTC"))
    ws.cell(row=row + 2, column=1, value="Generated by").font = header_font
    ws.cell(row=row + 2, column=2, value=document.created_by_name or "")

    for column in range(1, 7):
        ws.column_dimensions[chr(64 + column)].width = 22

    output = BytesIO()
    wb.save(output)
    output.seek(0)
    return output


@prototype_bp.route("/dashboard", methods=["GET"])
def prototype_dashboard():
    limit = request.args.get("limit", type=int) or 8
    try:
        data = prototype_service.get_dashboard(limit=limit)
        return jsonify(data), 200
    except PrototypeServiceError as error:
        current_app.logger.error("Failed to load prototype dashboard: %s", error)
        return jsonify({"status": "error", "message": str(error)}), 500


@prototype_bp.route("/health", methods=["GET"])
def prototype_health():
    try:
        total = PrototypeDocument.query.count()
        completed = (
            PrototypeDocument.query.filter(func.lower(PrototypeDocument.status).in_(("done", "completed"))).count()
        )
        backlog = max(total - (completed or 0), 0)
        latest = (
            PrototypeDocument.query.order_by(PrototypeDocument.updated_at.desc().nullslast())
            .with_entities(PrototypeDocument.updated_at)
            .first()
        )
        report_health_status("prototype", True, backlog=backlog)
        return jsonify(
            {
                "status": "ok",
                "documents": total,
                "backlog": backlog,
                "latestUpdate": latest.updated_at.isoformat() if latest and latest.updated_at else None,
            }
        ), 200
    except Exception as error:
        current_app.logger.error("Prototype health check failed: %s", error)
        report_health_status("prototype", False)
        return jsonify({"status": "error", "message": str(error)}), 500


def _create_action(document: PrototypeDocument, action: str, actor: dict | None = None, note: str | None = None):
    actor = actor or {}
    record = PrototypeAction(
        document_id=document.id,
        action=action,
        actor_role=actor.get("role"),
        actor_name=actor.get("name"),
        note=note,
    )
    db.session.add(record)


def _notify_roles(document: PrototypeDocument, roles: list[str], message: str):
    if not roles:
        return
    recipients = User.query.filter(User.role.in_(roles)).all()
    subject = f"[Prototype] {document.doc_no}"
    for user in recipients:
        notification = Notification(
            user_email=user.email,
            title=f"[Prototype] {document.doc_no}",
            message=message,
        )
        db.session.add(notification)
        if user.email:
            try:
                schedule_email_notification(
                    user.email,
                    subject,
                    f"{message}\n\nDocument: {document.doc_no}\nStatus: {document.status}",
                )
            except Exception as error:  # email issues shouldn't break request flow
                current_app.logger.warning(
                    "Email notify failed for prototype %s to %s: %s",
                    document.doc_no,
                    user.email,
                    error,
                )


def _get_frontend_url() -> str:
    return (
        current_app.config.get("FRONTEND_URL")
        or current_app.config.get("FRONTEND_BASE_URL")
        or os.getenv("FRONTEND_URL")
        or os.getenv("FRONTEND_BASE_URL")
        or default_frontend_base_url()
    ).rstrip("/")


def _prototype_form_link(document: PrototypeDocument) -> str:
    return f"{_get_frontend_url()}/forms/new-prototype/{document.id}"


def _resolve_uploaded_public_path(public_path: Optional[str]) -> Optional[str]:
    path = str(public_path or "").strip()
    if not path.startswith("/uploads/"):
        return None
    relative_path = path[len("/uploads/") :].replace("/", os.sep)
    backend_root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    uploads_root = os.path.join(backend_root, "uploads")
    absolute_path = os.path.abspath(os.path.join(uploads_root, relative_path))
    safe_root = os.path.abspath(uploads_root)
    if not absolute_path.startswith(safe_root + os.sep) and absolute_path != safe_root:
        return None
    if not os.path.isfile(absolute_path):
        return None
    return absolute_path


def _format_stage_email_status(stage: str) -> str:
    key = str(stage or "").strip().lower()
    if key == "early":
        return "Early approved"
    if key == "conditional":
        return "Conditional approved"
    if key == "done":
        return "Full approved"
    return key.title() if key else "Updated"


def _build_stage_update_email(
    document: PrototypeDocument,
    *,
    stage: str,
    approve_date: str,
    comment: str,
    actor_name: Optional[str],
) -> tuple[str, str, str]:
    status_text = _format_stage_email_status(stage)
    detail = (document.detail or "-").strip()
    line_no = (document.line_no or "-").strip()
    customer = (document.customer_name or "-").strip()
    model = (document.program_name or "-").strip()
    doc_no = (document.doc_no or "-").strip()
    form_link = _prototype_form_link(document)
    signer_name = (actor_name or document.created_by_name or "Requester").strip()

    subject = "Line qualification status update"
    safe_status = html.escape(status_text)
    safe_detail = html.escape(detail)
    safe_line_no = html.escape(line_no)
    safe_customer = html.escape(customer)
    safe_model = html.escape(model)
    safe_doc_no = html.escape(doc_no)
    safe_approve_date = html.escape(approve_date or "-")
    safe_comment = html.escape(comment or "-")
    safe_form_link = html.escape(form_link)
    safe_signer_name = html.escape(signer_name)

    body_lines = [
        "Dear management team",
        "",
        f"[Status] {status_text}",
        f"[Qualified detail] {detail}",
        f"[Line no.] {line_no}",
        f"[Customer] {customer}",
        "",
        (
            "Let me inform you that TNHK received the "
            f"{status_text.lower()} for {detail} (Line no. {line_no}) from {customer}."
        ),
        "This is an information notice only (not a request for approval). Please confirm receipt for your section on the review page when prompted.",
        f"Model / Program: {model}",
        f"Document no.: {doc_no}",
        f"Date of approve: {approve_date or '-'}",
    ]
    if comment:
        body_lines.append(f"Comment: {comment}")
    body_lines.extend(
        [
            f"Form link: {form_link}",
            "",
            "Best regards,",
            signer_name,
        ]
    )

    html_lines = [
        "<!doctype html>",
        "<html>",
        "<body style=\"margin:0;padding:0;background:#f3f5f7;font-family:Arial,Helvetica,sans-serif;color:#222;\">",
        "<div style=\"max-width:860px;margin:24px auto;padding:0 12px;\">",
        "<div style=\"background:#ffffff;border:1px solid #d7dde5;border-radius:10px;padding:20px 22px;\">",
        "<div style=\"font-size:18px;font-weight:700;color:#1f2937;margin-bottom:14px;\">Line qualification status update"
        " <span style=\"font-size:12px;color:#c53030;font-weight:700;vertical-align:middle;\">Revised</span></div>",
        "<div style=\"font-size:14px;font-weight:700;margin-bottom:8px;\">Dear management team</div>",
        "<div style=\"display:flex;flex-wrap:wrap;gap:8px;margin-bottom:12px;\">",
        f"<span style=\"font-size:12px;color:#1d4ed8;\">[Status] <strong style=\"color:#111827;\">{safe_status}</strong></span>",
        f"<span style=\"font-size:12px;color:#1d4ed8;\">[Qualified detail] <strong style=\"color:#111827;\">{safe_detail}</strong></span>",
        f"<span style=\"font-size:12px;color:#1d4ed8;\">[Line no.] <strong style=\"color:#111827;\">{safe_line_no}</strong></span>",
        f"<span style=\"font-size:12px;color:#1d4ed8;\">[Customer] <strong style=\"color:#111827;\">{safe_customer}</strong></span>",
        "</div>",
        (
            "<div style=\"font-size:14px;line-height:1.65;margin-bottom:8px;\">"
            "Let me inform you that TNHK received the "
            f"<span style=\"color:#d32f2f;font-weight:700;\">{safe_status.lower()}</span> for "
            f"<span style=\"color:#d32f2f;\">{safe_detail}</span> "
            f"(Line no. <span style=\"color:#d32f2f;\">{safe_line_no}</span>) from "
            f"<span style=\"color:#d32f2f;\">{safe_customer}</span>."
            "</div>"
        ),
        "<div style=\"font-size:14px;line-height:1.6;margin-bottom:10px;\">"
        "This is an <strong>information notice</strong> only (not a request for approval). "
        "Please confirm receipt for your section on the review page when prompted.</div>",
        "<table role=\"presentation\" cellpadding=\"0\" cellspacing=\"0\" style=\"width:100%;border-collapse:collapse;margin:10px 0 14px;\">",
        "<tr><td style=\"padding:6px 0;font-size:13px;color:#4b5563;width:160px;\">Model / Program</td>"
        f"<td style=\"padding:6px 0;font-size:13px;color:#111827;\">{safe_model}</td></tr>",
        "<tr><td style=\"padding:6px 0;font-size:13px;color:#4b5563;\">Document no.</td>"
        f"<td style=\"padding:6px 0;font-size:13px;color:#111827;\">{safe_doc_no}</td></tr>",
        "<tr><td style=\"padding:6px 0;font-size:13px;color:#4b5563;\">Date of approve</td>"
        f"<td style=\"padding:6px 0;font-size:13px;color:#111827;\">{safe_approve_date}</td></tr>",
        "<tr><td style=\"padding:6px 0;font-size:13px;color:#4b5563;vertical-align:top;\">Comment</td>"
        f"<td style=\"padding:6px 0;font-size:13px;color:#111827;\">{safe_comment}</td></tr>",
        "<tr><td style=\"padding:6px 0;font-size:13px;color:#4b5563;vertical-align:top;\">Form link</td>"
        f"<td style=\"padding:6px 0;font-size:13px;\"><a href=\"{safe_form_link}\" style=\"color:#1d4ed8;text-decoration:underline;\">{safe_form_link}</a></td></tr>",
        "</table>",
        "<div style=\"margin-top:14px;font-size:14px;line-height:1.6;\">Best regards,<br/>"
        f"{safe_signer_name}</div>",
        "<div style=\"margin-top:18px;padding-top:10px;border-top:1px dashed #d7dde5;font-size:12px;color:#4b5563;\">"
        "<strong>File attachment:</strong> Stage attachment (approve/reject email or image) will be attached if uploaded in the form."
        "</div>",
        "</div>",
        "</div>",
        "</body>",
        "</html>",
    ]
    html_body = "".join(html_lines)
    return subject, "\n".join(body_lines), html_body


def _build_rejection_email(
    document: PrototypeDocument,
    *,
    stage: str,
    approve_date: str,
    comment: str,
    actor_name: Optional[str],
) -> tuple[str, str, str]:
    stage_label = _format_stage_email_status(stage)
    detail = (document.detail or "-").strip()
    line_no = (document.line_no or "-").strip()
    customer = (document.customer_name or "-").strip()
    model = (document.program_name or "-").strip()
    doc_no = (document.doc_no or "-").strip()
    form_link = _prototype_form_link(document)
    signer_name = (actor_name or document.created_by_name or "Requester").strip()

    subject = "Prototype request rejected"
    safe_stage = html.escape(stage_label)
    safe_detail = html.escape(detail)
    safe_line_no = html.escape(line_no)
    safe_customer = html.escape(customer)
    safe_model = html.escape(model)
    safe_doc_no = html.escape(doc_no)
    safe_comment = html.escape(comment or "-")
    safe_form_link = html.escape(form_link)
    safe_signer_name = html.escape(signer_name)

    body_lines = [
        "Dear management team",
        "",
        f"The prototype request was rejected at the {stage_label} stage.",
        f"[Qualified detail] {detail}",
        f"[Line no.] {line_no}",
        f"[Customer] {customer}",
        f"Model / Program: {model}",
        f"Document no.: {doc_no}",
        f"Date of approve (if any): {approve_date or '-'}",
        f"Reason: {comment or '-'}",
        f"Form link: {form_link}",
        "",
        "Best regards,",
        signer_name,
    ]
    html_body = (
        "<!doctype html><html><body style=\"margin:0;padding:0;background:#f3f5f7;font-family:Arial,Helvetica,sans-serif;color:#222;\">"
        "<div style=\"max-width:860px;margin:24px auto;padding:0 12px;\">"
        "<div style=\"background:#ffffff;border:1px solid #d7dde5;border-radius:10px;padding:20px 22px;\">"
        "<div style=\"font-size:18px;font-weight:700;color:#b91c1c;margin-bottom:14px;\">Prototype request rejected</div>"
        f"<div style=\"font-size:14px;line-height:1.65;margin-bottom:10px;\">The request was <strong>rejected</strong> at the "
        f"<span style=\"color:#b91c1c;\">{safe_stage}</span> stage.</div>"
        "<table role=\"presentation\" cellpadding=\"0\" cellspacing=\"0\" style=\"width:100%;border-collapse:collapse;margin:10px 0 14px;\">"
        "<tr><td style=\"padding:6px 0;font-size:13px;color:#4b5563;width:160px;\">Qualified detail</td>"
        f"<td style=\"padding:6px 0;font-size:13px;color:#111827;\">{safe_detail}</td></tr>"
        "<tr><td style=\"padding:6px 0;font-size:13px;color:#4b5563;\">Line no.</td>"
        f"<td style=\"padding:6px 0;font-size:13px;color:#111827;\">{safe_line_no}</td></tr>"
        "<tr><td style=\"padding:6px 0;font-size:13px;color:#4b5563;\">Customer</td>"
        f"<td style=\"padding:6px 0;font-size:13px;color:#111827;\">{safe_customer}</td></tr>"
        "<tr><td style=\"padding:6px 0;font-size:13px;color:#4b5563;\">Model / Program</td>"
        f"<td style=\"padding:6px 0;font-size:13px;color:#111827;\">{safe_model}</td></tr>"
        "<tr><td style=\"padding:6px 0;font-size:13px;color:#4b5563;\">Document no.</td>"
        f"<td style=\"padding:6px 0;font-size:13px;color:#111827;\">{safe_doc_no}</td></tr>"
        "<tr><td style=\"padding:6px 0;font-size:13px;color:#4b5563;vertical-align:top;\">Reason</td>"
        f"<td style=\"padding:6px 0;font-size:13px;color:#111827;\">{safe_comment}</td></tr>"
        "<tr><td style=\"padding:6px 0;font-size:13px;color:#4b5563;vertical-align:top;\">Form link</td>"
        f"<td style=\"padding:6px 0;font-size:13px;\"><a href=\"{safe_form_link}\" style=\"color:#1d4ed8;text-decoration:underline;\">{safe_form_link}</a></td></tr>"
        "</table>"
        f"<div style=\"margin-top:14px;font-size:14px;line-height:1.6;\">Best regards,<br/>{safe_signer_name}</div>"
        "</div></div></body></html>"
    )
    return subject, "\n".join(body_lines), html_body


def _notify_management_rejection_email(
    document: PrototypeDocument,
    *,
    stage: str,
    approve_date: str,
    comment: str,
    actor_name: Optional[str],
) -> None:
    recipients = User.query.filter(User.role.in_(MANAGER_NOTIFY_ROLES)).all()
    if not recipients:
        return

    subject, body, html_body = _build_rejection_email(
        document,
        stage=stage,
        approve_date=approve_date,
        comment=comment,
        actor_name=actor_name,
    )
    notification_message = f"Prototype rejected at {_format_stage_email_status(stage)} stage."

    app = current_app._get_current_object()
    email_jobs = []
    for user in recipients:
        normalized_email = str(getattr(user, "email", "") or "").strip()
        if not normalized_email:
            continue
        db.session.add(
            Notification(
                user_email=normalized_email,
                title=f"[Prototype] {document.doc_no} — Rejected",
                message=notification_message,
            )
        )
        email_jobs.append(normalized_email)

    if not email_jobs:
        return

    def _send_async():
        with app.app_context():
            for normalized_email in email_jobs:
                try:
                    schedule_email_notification(
                        normalized_email,
                        subject,
                        body,
                        html_body=html_body,
                    )
                except Exception as error:
                    app.logger.warning(
                        "Email notify failed for prototype rejection %s to %s: %s",
                        document.doc_no,
                        normalized_email,
                        error,
                    )

    Thread(target=_send_async, daemon=True).start()


def _notify_manager_stage_update_email(
    document: PrototypeDocument,
    *,
    stage: str,
    approve_date: str,
    comment: str,
    actor_name: Optional[str],
    attachment: Optional[dict] = None,
) -> None:
    recipients = User.query.filter(User.role.in_(MANAGER_NOTIFY_ROLES)).all()
    if not recipients:
        return

    subject, body, html_body = _build_stage_update_email(
        document,
        stage=stage,
        approve_date=approve_date,
        comment=comment,
        actor_name=actor_name,
    )
    notification_message = f"{_format_stage_email_status(stage)} updated — managers notified (FYI)."

    email_attachments = []
    if isinstance(attachment, dict):
        abs_path = _resolve_uploaded_public_path(attachment.get("filePath"))
        if abs_path:
            email_attachments.append(
                {
                    "path": abs_path,
                    "name": attachment.get("fileName") or os.path.basename(abs_path),
                    "mimetype": attachment.get("fileType") or None,
                }
            )

    app = current_app._get_current_object()
    email_jobs = []
    for user in recipients:
        normalized_email = str(getattr(user, "email", "") or "").strip()
        if not normalized_email:
            continue
        db.session.add(
            Notification(
                user_email=normalized_email,
                title=f"[Prototype] {document.doc_no}",
                message=notification_message,
            )
        )
        email_jobs.append(normalized_email)

    if not email_jobs:
        return

    # Send emails in background so stage-update API can return fast.
    def _send_async():
        with app.app_context():
            for normalized_email in email_jobs:
                try:
                    schedule_email_notification(
                        normalized_email,
                        subject,
                        body,
                        html_body=html_body,
                        attachments=email_attachments,
                    )
                except Exception as error:
                    app.logger.warning(
                        "Email notify failed for prototype stage-update %s to %s: %s",
                        document.doc_no,
                        normalized_email,
                        error,
                    )

    Thread(target=_send_async, daemon=True).start()


def _notify_requester(document: PrototypeDocument, message: str):
    if not document.created_by_id:
        return
    requester = User.query.get(document.created_by_id)
    if not requester or not requester.email:
        return
    notification = Notification(
        user_email=requester.email,
        title=f"[Prototype] {document.doc_no}",
        message=message,
    )
    db.session.add(notification)
    try:
        schedule_email_notification(
            requester.email,
            f"[Prototype] {document.doc_no}",
            f"{message}\n\nDocument: {document.doc_no}\nStatus: {document.status}",
        )
    except Exception as error:
        current_app.logger.warning(
            "Email notify failed for prototype %s to requester %s: %s",
            document.doc_no,
            requester.email,
            error,
        )


def _extract_ack_sections(document: PrototypeDocument, stage: str) -> Set[str]:
    stage_key = (stage or "").strip().lower()
    sections: Set[str] = set()
    for action in list(document.actions or []):
        if (action.action or "").strip().lower() != "section_acknowledge":
            continue
        note = str(action.note or "")
        if ":" not in note:
            continue
        raw_stage, raw_section = note.split(":", 1)
        if raw_stage.strip().lower() != stage_key:
            continue
        section = raw_section.strip().upper()
        if section:
            sections.add(section)
    return sections


def _required_ack_sections() -> List[str]:
    # Customer flow requires acknowledge from all configured sections every round.
    # Keep this fixed to SECTION_ORDER (not dynamic by currently active users).
    return [code for code in SECTION_ORDER if code]


def _stage_progress(document: PrototypeDocument) -> Dict[str, object]:
    """Return FYI receipt tracking for every submitted stage (non-blocking)."""
    step = str(document.current_step or "").strip().lower()
    required_sections = _required_ack_sections()

    # Determine which stages have been submitted (have a requester_update_* action).
    submitted_stages: List[str] = []
    stage_action_map = {
        "requester_update_early": "early",
        "requester_update_conditional": "conditional",
        "requester_update_done": "done",
    }
    for action in list(document.actions or []):
        action_key = str(action.action or "").strip().lower()
        stage = stage_action_map.get(action_key)
        if stage and stage not in submitted_stages:
            submitted_stages.append(stage)

    stages: Dict[str, Dict[str, object]] = {}
    for stage in submitted_stages:
        acknowledged_sections = sorted(_extract_ack_sections(document, stage))
        pending_sections = [s for s in required_sections if s not in acknowledged_sections]
        stages[stage] = {
            "requiredSections": required_sections,
            "acknowledgedSections": acknowledged_sections,
            "pendingSections": pending_sections,
            "acknowledgedCount": len(acknowledged_sections),
            "requiredCount": len(required_sections),
            "isComplete": len(pending_sections) == 0 and len(required_sections) > 0,
        }

    return {
        "currentStep": step,
        "stages": stages,
    }


def _parse_stage_update_note(note: Optional[str]) -> Dict[str, object]:
    raw = str(note or "").strip()
    if not raw:
        return {"approveDate": "", "comment": "", "attachment": None, "decision": None}
    try:
        parsed = json.loads(raw)
        if isinstance(parsed, dict):
            attachment = parsed.get("attachment")
            if not isinstance(attachment, dict):
                attachment = None
            else:
                attachment = {
                    "fileName": str(attachment.get("fileName") or "").strip(),
                    "filePath": str(attachment.get("filePath") or "").strip(),
                    "fileType": str(attachment.get("fileType") or "").strip(),
                }
                if not attachment["filePath"]:
                    attachment = None
            decision = parsed.get("decision")
            decision_str = str(decision).strip().lower() if decision is not None else ""
            if decision_str not in {"approve", "skip", "reject"}:
                decision_str = ""
            return {
                "approveDate": str(parsed.get("approveDate") or "").strip(),
                "comment": str(parsed.get("comment") or "").strip(),
                "attachment": attachment,
                "decision": decision_str or None,
            }
    except Exception:
        pass
    if "|" in raw:
        approve_date, comment = raw.split("|", 1)
        return {"approveDate": approve_date.strip(), "comment": comment.strip(), "attachment": None, "decision": None}
    return {"approveDate": "", "comment": raw, "attachment": None, "decision": None}


def _collect_stage_updates(document: PrototypeDocument) -> Dict[str, Dict[str, Optional[str]]]:
    action_map = {
        "requester_update_early": "early",
        "requester_update_conditional": "conditional",
        "requester_update_done": "done",
    }
    updates: Dict[str, Dict[str, Optional[str]]] = {}
    for action in sorted(list(document.actions or []), key=lambda entry: entry.created_at or datetime.min):
        action_key = str(action.action or "").strip().lower()
        stage = action_map.get(action_key)
        if not stage:
            continue
        parsed_note = _parse_stage_update_note(action.note)
        updates[stage] = {
            "approveDate": parsed_note.get("approveDate") or None,
            "comment": parsed_note.get("comment") or None,
            "attachment": parsed_note.get("attachment") or None,
            "decision": parsed_note.get("decision") or None,
            "updatedAt": action.created_at.isoformat() if action.created_at else None,
            "updatedBy": action.actor_name or None,
            "updatedRole": action.actor_role or None,
        }
    return updates


def _serialize_document(document: PrototypeDocument, *, include_children: bool = True) -> Dict[str, object]:
    payload = document.to_dict(include_children=include_children)
    payload["stageProgress"] = _stage_progress(document)
    payload["stageUpdates"] = _collect_stage_updates(document)
    payload["sampleShipmentLines"] = _sample_lines_for_api(document)
    return payload


@prototype_bp.route("/next-docno", methods=["GET"])
def next_doc_no():
    return jsonify({"doc_no": _generate_doc_no()}), 200


@prototype_bp.route("", methods=["GET"])
def list_documents():
    status = request.args.get("status")
    search = request.args.get("q")
    query = PrototypeDocument.query
    if status:
        query = query.filter_by(status=status)
    if search:
        like = f"%{search}%"
        query = query.filter(
            or_(
                PrototypeDocument.doc_no.ilike(like),
                PrototypeDocument.program_name.ilike(like),
                PrototypeDocument.part_no.ilike(like),
                PrototypeDocument.customer_name.ilike(like),
            )
        )
    documents = query.order_by(PrototypeDocument.created_at.desc()).all()
    return jsonify({"documents": [_serialize_document(doc, include_children=False) for doc in documents]}), 200


@prototype_bp.route("/<int:doc_id>", methods=["GET"])
def get_document(doc_id: int):
    document = PrototypeDocument.query.get(doc_id)
    if not document:
        return jsonify({"message": "Document not found"}), 404
    return jsonify(_serialize_document(document, include_children=True)), 200


@prototype_bp.route("", methods=["POST"])
def create_document():
    payload = request.get_json() or {}

    actor_role = _normalize_role(payload.get("actorRole"))
    if actor_role not in CORE_EDITOR_ROLES:
        return jsonify({"message": "Permission denied for creating prototype document"}), 403

    document = PrototypeDocument(
        doc_no=_draft_doc_no(),
        issue_date=payload.get("issueDate"),
        program_name=payload.get("programName"),
        line_no=payload.get("lineNo"),
        detail=payload.get("detail"),
        customer_name=payload.get("customerName"),
        part_no=None,
        ppi_no=payload.get("ppiNo"),
        ifc_master_plan_no=payload.get("ifcMasterPlanNo"),
        ecn_or_spcn_no=None,
        concern_flag=bool(payload.get("concernFlag")),
        concern_note=payload.get("concernNote"),
        status="draft",
        current_step="draft",
        created_by_id=payload.get("createdById"),
        created_by_name=payload.get("createdByName"),
    )
    db.session.add(document)
    db.session.flush()

    _apply_sample_shipment_payload(document, payload)

    _apply_check_items(document, payload.get("checkItems") or [])
    _apply_signature_updates(document, payload.get("signatures") or [], actor_role)

    _create_action(
        document,
        "create",
        actor={
            "role": payload.get("actorRole") or "requester",
            "name": payload.get("createdByName"),
        },
    )
    db.session.commit()
    record_audit_log(
        "prototype",
        "create_document",
        actor_email=(payload.get("createdByEmail") or "").lower() or None,
        actor_role=payload.get("actorRole"),
        actor_name=payload.get("createdByName"),
        reference=document.doc_no,
        description="Created prototype document",
        metadata={"programName": document.program_name, "lineNo": document.line_no},
    )

    return jsonify({"message": "Created", "document": _serialize_document(document)}), 201


@prototype_bp.route("/<int:doc_id>", methods=["PUT"])
def update_document(doc_id: int):
    document = PrototypeDocument.query.get(doc_id)
    if not document:
        return jsonify({"message": "Document not found"}), 404

    payload = request.get_json() or {}
    actor_role = _normalize_role(payload.get("actorRole"))
    actor_name = payload.get("actorName")

    can_edit_core = _can_edit_core_fields(document, actor_role)
    signature_permitted = _actor_has_signature_scope(actor_role)
    signature_changed = False
    signature_keys: List[str] = []

    if "signatures" in payload:
        signature_changed, signature_keys = _apply_signature_updates(
            document,
            payload.get("signatures") or [],
            actor_role,
        )

    if not can_edit_core and not signature_permitted:
        return jsonify({"message": "Permission denied"}), 403

    if can_edit_core:
        core_fields = [
            "issueDate",
            "programName",
            "lineNo",
            "detail",
            "customerName",
            "ppiNo",
            "ifcMasterPlanNo",
            "concernFlag",
            "concernNote",
        ]
        for key in core_fields:
            value = payload.get(key)
            if value is not None:
                setattr(document, _camel_to_snake(key), value)

        if any(
            k in payload
            for k in ("sampleShipmentLines", "partNo", "ecnOrSpcnNo")
        ):
            _apply_sample_shipment_payload(document, payload)

        if "checkItems" in payload:
            _apply_check_items(document, payload.get("checkItems") or [])

    if payload.get("status") and actor_role in ADMIN_ROLES:
        document.status = payload.get("status")
    if payload.get("currentStep") and actor_role in ADMIN_ROLES:
        document.current_step = payload.get("currentStep")

    document.updated_at = datetime.utcnow()

    _create_action(
        document,
        "update",
        actor={"role": actor_role, "name": actor_name},
        note=payload.get("note") or ("signatures: " + ", ".join(signature_keys) if signature_keys else None),
    )

    db.session.commit()
    record_audit_log(
        "prototype",
        "update_document",
        actor_email=(payload.get("actorEmail") or "").lower() or None,
        actor_role=payload.get("actorRole"),
        actor_name=actor_name,
        reference=document.doc_no,
        description="Updated prototype document",
        metadata={"signatureChanged": signature_changed, "signatureKeys": signature_keys},
    )

    return jsonify({"message": "Updated", "document": _serialize_document(document)}), 200


def _camel_to_snake(value: str) -> str:
    result = []
    for idx, char in enumerate(value):
        if char.isupper() and idx > 0:
            result.append("_")
        result.append(char.lower())
    return "".join(result)


@prototype_bp.route("/<int:doc_id>/submit", methods=["POST"])
def submit_document(doc_id: int):
    document = PrototypeDocument.query.get(doc_id)
    if not document:
        return jsonify({"message": "Document not found"}), 404

    actor = request.get_json() or {}
    actor_role = _normalize_role(actor.get("actorRole"))
    if actor_role not in SUBMIT_ROLES:
        return jsonify({"message": "Only requester, admin, or IFC manager can submit this form"}), 403
    if str(document.status or "").strip().lower() != "draft":
        return jsonify({"message": "Only draft document can be submitted"}), 400

    doc_no_val = str(document.doc_no or "")
    if doc_no_val.upper().startswith("DRAFT-"):
        document.doc_no = _generate_doc_no()

    document.status = "pending"
    document.current_step = "requester_early_update"
    document.updated_at = datetime.utcnow()

    _create_action(document, "submit_pending", actor={"role": actor_role, "name": actor.get("actorName")})

    db.session.commit()
    record_audit_log(
        "prototype",
        "submit_document",
        actor_email=(actor.get("actorEmail") or "").lower() or None,
        actor_role=actor.get("actorRole"),
        actor_name=actor.get("actorName"),
        reference=document.doc_no,
        description="Submitted prototype document",
        metadata={"currentStep": document.current_step},
    )
    return jsonify({"message": "Submitted", "document": _serialize_document(document)}), 200


@prototype_bp.route("/<int:doc_id>/stage-update", methods=["POST"])
def update_stage(doc_id: int):
    document = PrototypeDocument.query.get(doc_id)
    if not document:
        return jsonify({"message": "Document not found"}), 404

    payload = request.get_json() or {}
    actor_role = _normalize_role(payload.get("actorRole"))
    if actor_role not in SUBMIT_ROLES:
        return jsonify({"message": "Only requester, admin, or IFC manager can update approve stages"}), 403

    if str(document.status or "").strip().lower() == "rejected":
        return jsonify({"message": "Document is rejected"}), 400

    response, status = handle_update_stage(
        document=document,
        payload=payload,
        actor_role=actor_role,
        requester_stage_flow=REQUESTER_STAGE_FLOW,
        ack_step_flow=ACK_STEP_FLOW,
        admin_roles=ADMIN_ROLES,
        create_action=_create_action,
        approve_date_error_future=_approve_date_error_future,
        notify_management_rejection_email=_notify_management_rejection_email,
        notify_manager_stage_update_email=_notify_manager_stage_update_email,
        record_audit_log=record_audit_log,
        serialize_document=_serialize_document,
    )
    if status < 400:
        db.session.commit()
    return response, status


@prototype_bp.route("/<int:doc_id>/acknowledge", methods=["POST"])
def acknowledge_stage(doc_id: int):
    document = PrototypeDocument.query.get(doc_id)
    if not document:
        return jsonify({"message": "Document not found"}), 404

    if str(document.status or "").strip().lower() == "rejected":
        return jsonify({"message": "Document is rejected"}), 400

    payload = request.get_json() or {}
    actor_role = _normalize_role(payload.get("actorRole"))
    response, status = handle_acknowledge_stage(
        document=document,
        payload=payload,
        actor_role=actor_role,
        requester_stage_flow=REQUESTER_STAGE_FLOW,
        ack_step_flow=ACK_STEP_FLOW,
        manager_role_to_section=MANAGER_ROLE_TO_SECTION,
        admin_roles=ADMIN_ROLES,
        required_ack_sections=_required_ack_sections,
        extract_ack_sections=_extract_ack_sections,
        create_action=_create_action,
        record_audit_log=record_audit_log,
        serialize_document=_serialize_document,
    )
    response_payload = response.get_json(silent=True) or {}
    if status < 400 and "Receipt already recorded" not in str(response_payload.get("message") or ""):
        db.session.commit()
    return response, status


@prototype_bp.route("/<int:doc_id>/sign", methods=["POST"])
def sign_section(doc_id: int):
    document = PrototypeDocument.query.get(doc_id)
    if not document:
        return jsonify({"message": "Document not found"}), 404

    if str(document.status or "").strip().lower() == "rejected":
        return jsonify({"message": "Document is rejected"}), 400

    payload = request.get_json() or {}
    actor_role = _normalize_role(payload.get("actorRole"))
    section_code = (payload.get("sectionCode") or "").upper()
    role_type = payload.get("roleType") or "manager"
    if not section_code:
        return jsonify({"message": "sectionCode is required"}), 400

    updated, _ = _apply_signature_updates(
        document,
        [payload],
        actor_role,
    )

    if not updated:
        return jsonify({"message": "Permission denied for this signature"}), 403

    signature = PrototypeSignature.query.filter_by(
        document_id=document.id,
        section_code=section_code,
        role_type=role_type,
        part=payload.get("part") or "part2",
    ).first()

    _create_action(
        document,
        "sign",
        actor={"role": payload.get("actorRole"), "name": payload.get("actorName")},
        note=f"{section_code}:{role_type}",
    )

    db.session.commit()
    record_audit_log(
        "prototype",
        "sign_section",
        actor_email=(payload.get("actorEmail") or "").lower() or None,
        actor_role=payload.get("actorRole"),
        actor_name=payload.get("actorName"),
        reference=document.doc_no,
        description="Prototype section signed",
        metadata={"section": section_code, "roleType": role_type},
    )
    return jsonify({"message": "Signed", "signature": signature.to_dict()}), 200


@prototype_bp.route("/<int:doc_id>/complete", methods=["POST"])
def complete_document(doc_id: int):
    document = PrototypeDocument.query.get(doc_id)
    if not document:
        return jsonify({"message": "Document not found"}), 404

    payload = request.get_json() or {}
    actor_role = _normalize_role(payload.get("actorRole"))
    if actor_role not in COMPLETE_ROLES:
        return jsonify({"message": "Permission denied"}), 403
    if str(document.current_step or "").strip().lower() != "completed":
        return jsonify(
            {
                "message": (
                    "Document cannot be completed yet. "
                    "Please finish the manager notification (FYI) steps for Early, Conditional and Full approve."
                )
            }
        ), 400

    document.status = "done"
    document.current_step = "completed"
    document.updated_at = datetime.utcnow()

    _create_action(
        document,
        "complete",
        actor={"role": actor_role, "name": payload.get("actorName")},
    )

    _notify_roles(document, ["admin", "requester"], f"{document.doc_no} has been completed.")
    _notify_requester(
        document,
        f"{document.doc_no} has been completed. Thank you for your submission.",
    )

    db.session.commit()
    record_audit_log(
        "prototype",
        "complete_document",
        actor_email=(payload.get("actorEmail") or "").lower() or None,
        actor_role=payload.get("actorRole"),
        actor_name=payload.get("actorName"),
        reference=document.doc_no,
        description="Completed prototype document",
    )
    return jsonify({"message": "Completed", "document": _serialize_document(document)}), 200


@prototype_bp.route("/<int:doc_id>/export", methods=["GET"])
def export_document(doc_id: int):
    document = PrototypeDocument.query.get(doc_id)
    if not document:
        return jsonify({"message": "Document not found"}), 404

    fmt = (request.args.get("format") or "excel").lower()
    if fmt not in {"excel", "xlsx"}:
        return jsonify({"message": "Unsupported export format"}), 400

    output = _build_excel_workbook(document)
    filename = f"{document.doc_no or 'prototype'}_{datetime.utcnow().strftime('%Y%m%d_%H%M%S')}.xlsx"

    return send_file(
        output,
        mimetype="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        as_attachment=True,
        download_name=filename,
    )
