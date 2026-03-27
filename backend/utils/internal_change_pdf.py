from __future__ import annotations

from io import BytesIO

import json

from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.pdfgen import canvas

from models import InternalChangeRequest

PART_ORDER = ("part1", "part2", "part3", "part4")
PART_TITLES = {
    "part1": "Part 1 - Proposal of change request and impact assessment",
    "part2": "Part 2 - Implement request change",
    "part3": "Part 3 - Review result and final approval",
    "part4": "Part 4 - Closure change request",
}


def _as_list(value):
    if isinstance(value, list):
        return value
    if not value:
        return []
    if isinstance(value, str):
        try:
            return json.loads(value)
        except json.JSONDecodeError:
            return []
    return []


def _load_json_field(value, default):
    if value is None:
        return default
    if isinstance(value, (dict, list)):
        return value
    if isinstance(value, str):
        text = value.strip()
        if not text:
            return default
        try:
            return json.loads(text)
        except Exception:
            return default
    return default


def _wrap_lines(text: str, width: int = 90) -> list[str]:
    if not text:
        return []
    words = text.split()
    lines: list[str] = []
    current: list[str] = []
    count = 0
    for word in words:
        if count + len(word) + (1 if current else 0) > width:
            lines.append(" ".join(current))
            current = [word]
            count = len(word)
        else:
            current.append(word)
            count += len(word) + (1 if current else 0)
    if current:
        lines.append(" ".join(current))
    return lines


def _normalize_text(value) -> str:
    return str(value or "").strip()


def _humanize(value) -> str:
    text = _normalize_text(value)
    if not text:
        return "-"
    return text.replace("_", " ").title()


def _yes_no_label(value) -> str:
    normalized = _normalize_text(value).lower()
    if not normalized:
        return "-"
    if normalized in {"yes", "need", "required", "true"}:
        return "Yes"
    if normalized in {"no", "no_need", "false"}:
        return "No"
    return _humanize(value)


def _bool_label(value) -> str:
    return "Yes" if bool(value) else "No"


def _join_lines(values) -> str:
    parts = [_normalize_text(value) for value in values if _normalize_text(value)]
    return "\n".join(parts) if parts else "-"


def _format_contact(contact) -> str:
    if not isinstance(contact, dict):
        return "-"
    name = _normalize_text(contact.get("name"))
    email = _normalize_text(contact.get("email"))
    department = _normalize_text(contact.get("department"))
    parts = [part for part in (name, email, department) if part]
    return " / ".join(parts) if parts else "-"


def _format_documents(record: InternalChangeRequest) -> str:
    rows = []
    for doc in record.related_documents or []:
        line = " / ".join(
            value
            for value in (
                _normalize_text(doc.document_name),
                _normalize_text(doc.document_number),
                _normalize_text(doc.responsible),
                _normalize_text(doc.due_date),
            )
            if value
        )
        if line:
            rows.append(line)
    return "\n".join(rows) if rows else "-"


def _format_attachments(record: InternalChangeRequest, allowed_types: set[str] | None = None) -> str:
    rows = []
    for attachment in record.attachments or []:
        file_type = _normalize_text(attachment.file_type)
        if allowed_types and file_type not in allowed_types:
            continue
        line = " / ".join(
            value
            for value in (
                _normalize_text(attachment.file_name),
                file_type,
            )
            if value
        )
        if line:
            rows.append(line)
    return "\n".join(rows) if rows else "-"


def _format_signoff(name=None, date=None, comment=None) -> str:
    parts = []
    if _normalize_text(name):
        parts.append(_normalize_text(name))
    if _normalize_text(date):
        parts.append(_normalize_text(date))
    if _normalize_text(comment):
        parts.append(f"Comment: {_normalize_text(comment)}")
    return "\n".join(parts) if parts else "-"


def _format_signoff_entry(entry) -> str:
    if not isinstance(entry, dict):
        return "-"
    return _format_signoff(entry.get("name"), entry.get("date"), entry.get("comments") or entry.get("comment"))


def _wrap_text_lines(text: str | None, width: int = 88) -> list[str]:
    if text is None:
        return ["-"]
    raw_text = str(text).replace("\r", "")
    if not raw_text.strip():
        return ["-"]
    lines: list[str] = []
    for raw_line in raw_text.split("\n"):
        wrapped = _wrap_lines(raw_line.strip(), width=width) if raw_line.strip() else [""]
        lines.extend(wrapped or [""])
    return lines or ["-"]


def resolve_current_part_key(record: InternalChangeRequest) -> str:
    phase = _normalize_text(record.phase).lower()
    phase_status = _normalize_text(record.phase_status).lower()
    current_step = _normalize_text(record.current_step or record.phase_step).lower()

    if phase == "completed":
        return "part4"
    if phase == "cancelled":
        if record.closure_submitted_at or current_step in {
            "closure_submitted",
            "qa_closeout",
            "completed",
        }:
            return "part4"
        if (
            record.jnhk_submitted_at
            or _normalize_text(record.jnhk_result)
            or current_step in {
                "qa_registration",
                "cqe_review",
                "cqe_chief_review",
                "cqe_manager_review",
                "exec_fgm_review",
                "exec_vp_review",
                "jnhk_liaison",
                "customer_approval",
                "review_complete",
                "jnhk_submitted",
                "jnhk_result_recorded",
            }
        ):
            return "part3"
        if record.implement_submitted_at or current_step in {
            "implement_submitted",
            "related_manager_review",
        }:
            return "part2"
        return "part1"

    if phase == "request" and phase_status != "approved":
        return "part1"
    if (phase == "request" and phase_status == "approved") or phase == "implement":
        return "part2"
    if (phase == "implement" and phase_status == "approved") or phase == "review":
        return "part3"
    if (phase == "review" and phase_status == "approved") or phase == "closure":
        return "part4"
    return "part1"


def _build_reached_part_keys(record: InternalChangeRequest) -> list[str]:
    current_part = resolve_current_part_key(record)
    reached: list[str] = []
    for part_key in PART_ORDER:
        reached.append(part_key)
        if part_key == current_part:
            break
    return reached or ["part1"]


def _derive_status_label(record: InternalChangeRequest, customer_meta: dict) -> str:
    manual_status = _normalize_text(customer_meta.get("statusLabel"))
    if manual_status:
        return manual_status

    raw_status = _normalize_text(record.status).lower()
    if raw_status == "cancelled":
        return "Cancelled"
    if raw_status == "rejected":
        return "Rejected"
    if raw_status == "completed":
        return "Completed"
    if raw_status == "draft":
        return "Draft"

    phase = _normalize_text(record.phase).lower()
    phase_labels = {
        "request": "On-Process PART 1",
        "implement": "On-Process PART 2",
        "review": "On-Process PART 3",
        "closure": "On-Process PART 4",
    }
    if phase in phase_labels:
        return phase_labels[phase]

    phase_status = _normalize_text(record.phase_status).lower()
    if phase_status == "approved":
        return "Approved"
    if phase_status == "pending":
        return "Pending"
    if phase_status == "in_progress":
        return "In Progress"

    return _normalize_text(record.status) or _normalize_text(record.phase_status)


def _build_common_rows(record: InternalChangeRequest, customer_meta: dict) -> list[tuple[str, str]]:
    return [
        ("Document No.", _normalize_text(record.doc_no) or f"ICR-{record.id}"),
        ("PCN No.", _normalize_text(customer_meta.get("pcnNo")) or _normalize_text(record.doc_no) or "-"),
        ("Status", _derive_status_label(record, customer_meta)),
        ("Current step", _humanize(record.current_step)),
        ("Requester", _normalize_text(record.requester_name) or "-"),
        ("Requester email", _normalize_text(record.requester_email) or "-"),
        ("Department", _normalize_text(record.requester_department) or "-"),
        ("Issue date", _normalize_text(record.issue_date) or "-"),
        ("Customer", _normalize_text(record.customer_name) or "-"),
        ("Model", _normalize_text(record.model_name) or "-"),
        ("Part No.", _normalize_text(record.part_no) or "-"),
    ]


def _build_part_sections(record: InternalChangeRequest, part_key: str) -> list[tuple[str, list[tuple[str, str]]]]:
    customer_meta = _load_json_field(record.customer_form_meta, {})
    route_plan = _load_json_field(record.route_plan, {})
    part3_review = customer_meta.get("part3Review") if isinstance(customer_meta, dict) else {}
    if not isinstance(part3_review, dict):
        part3_review = {}
    part3_matrix = _load_json_field(record.part3_signoff_matrix, {})
    part4_signoff = _load_json_field(record.part4_closure_signoff, {})

    part2_block = customer_meta.get("part2RequesterBlock") if isinstance(customer_meta, dict) else {}
    if not isinstance(part2_block, dict):
        part2_block = {}

    sections: list[tuple[str, list[tuple[str, str]]]] = [
        ("Document overview", _build_common_rows(record, customer_meta)),
    ]

    if part_key == "part1":
        sections.extend(
            [
                (
                    "Part 1 details",
                    [
                        ("Category items of change", _join_lines(_as_list(record.control_items))),
                        ("Implemented at processes", _join_lines(_as_list(record.implemented_processes))),
                        ("Description keywords", _normalize_text(customer_meta.get("part1DescriptionKeywords")) or "-"),
                        ("Detail of changes", _normalize_text(record.detail_of_change) or "-"),
                        ("Reason / purpose of change", _normalize_text(record.reason_of_change) or "-"),
                        ("Urgency type", _humanize(record.urgency_type)),
                        ("Specific impact", _yes_no_label(record.specific_impact)),
                        ("Change classification", _humanize(record.change_classification)),
                        ("Apply to other sites", _yes_no_label(record.apply_to_other_sites)),
                        ("Need JNHK approval", _yes_no_label(record.jnhk_approval)),
                        ("Trial before change", _yes_no_label(record.trial_before_change)),
                        ("Trial plan date", _normalize_text(record.trial_plan_date) or "-"),
                        ("Plan effective date", _normalize_text(record.plan_effective_date) or "-"),
                        ("Implemented before approved", _bool_label(record.implement_before_approved)),
                        ("Reason implement before approved", _normalize_text(record.reason_implement_before_approved) or "-"),
                        ("Expected permanent date", _normalize_text(record.expected_permanent_date) or "-"),
                        ("Requester section remark", _normalize_text(record.requester_section_remark) or "-"),
                    ],
                ),
                (
                    "Approval routing",
                    [
                        ("Chief", _format_contact(route_plan.get("chief"))),
                        ("Request manager", _format_contact(route_plan.get("requestManager"))),
                        ("DGM", _format_contact(route_plan.get("dgm") or route_plan.get("dom"))),
                        ("J Coordinator", _format_contact(route_plan.get("jCoordinator"))),
                        (
                            "Related managers",
                            _join_lines(
                                _format_contact(contact)
                                for contact in (route_plan.get("relatedManagers") or [])
                            ),
                        ),
                    ],
                ),
                (
                    "References",
                    [
                        ("Related documents", _format_documents(record)),
                        ("Attachments", _format_attachments(record)),
                    ],
                ),
            ]
        )
    elif part_key == "part2":
        sections.extend(
            [
                (
                    "Part 2 details",
                    [
                        ("Need permanent implement", _yes_no_label(customer_meta.get("part2NeedPermanentImplement"))),
                        (
                            "Expectation date of implement permanent change",
                            _normalize_text(customer_meta.get("part2ExpectationDate"))
                            or _normalize_text(record.expected_permanent_date)
                            or "-",
                        ),
                        ("Part 2 remark", _normalize_text(customer_meta.get("part2Remark")) or "-"),
                        ("Part 2 remark detail", _normalize_text(customer_meta.get("part2RemarkDetail")) or "-"),
                        ("Implemented date", _normalize_text(record.implemented_date) or "-"),
                    ],
                ),
                (
                    "Part 2 requester approval block",
                    [
                        ("Requester", _format_signoff_entry(part2_block.get("requesters"))),
                        ("Chief", _format_signoff_entry(part2_block.get("chief"))),
                        ("Manager", _format_signoff_entry(part2_block.get("manager"))),
                        ("DGM", _format_signoff_entry(part2_block.get("dgm"))),
                        ("J Coordinator", _format_signoff_entry(part2_block.get("jCoordinator"))),
                    ],
                ),
                (
                    "References",
                    [
                        ("Attachments", _format_attachments(record)),
                    ],
                ),
            ]
        )
    elif part_key == "part3":
        cqe_staff = part3_matrix.get("cqeDevStaff") if isinstance(part3_matrix, dict) else {}
        fgm = part3_matrix.get("fgm") if isinstance(part3_matrix, dict) else {}
        vp = part3_matrix.get("vp") if isinstance(part3_matrix, dict) else {}
        jnhk = part3_matrix.get("jnhk") if isinstance(part3_matrix, dict) else {}
        if not isinstance(cqe_staff, dict):
            cqe_staff = {}
        if not isinstance(fgm, dict):
            fgm = {}
        if not isinstance(vp, dict):
            vp = {}
        if not isinstance(jnhk, dict):
            jnhk = {}

        sections.extend(
            [
                (
                    "Part 3.1 review result",
                    [
                        ("Quality impact", _normalize_text(record.quality_impact_result) or _normalize_text(part3_review.get("qualityImpact")) or "-"),
                        ("Quality impact reason", _normalize_text(record.quality_impact_reason) or _normalize_text(part3_review.get("qualityImpactReason")) or "-"),
                        ("Quality impact remark", _normalize_text(part3_review.get("qualityImpactRemark")) or "-"),
                        ("Inform customer", _yes_no_label(record.inform_customer_required)),
                        ("Inform customer remark", _normalize_text(record.inform_customer_remark) or _normalize_text(part3_review.get("informChangeToCustomerRemark")) or "-"),
                        ("Monitoring request", _yes_no_label(record.monitoring_request_required)),
                        ("Monitoring request detail", _normalize_text(record.monitoring_request_detail) or _normalize_text(part3_review.get("requestDataAfterChangeRemark")) or "-"),
                        ("Follow-up / audit request", _yes_no_label(record.followup_audit_required)),
                        ("Follow-up / audit detail", _normalize_text(record.followup_audit_detail) or _normalize_text(part3_review.get("requestFollowUpAuditRemark")) or "-"),
                    ],
                ),
                (
                    "Part 3 approvals",
                    [
                        ("Control rank", _normalize_text(record.control_rank) or "-"),
                        ("Executive review required", _bool_label(record.exec_review_required)),
                        ("Executive review status", _humanize(record.exec_review_status)),
                        ("CQE / DEV received", _format_signoff(cqe_staff.get("receivedName"), cqe_staff.get("receivedDate"), cqe_staff.get("receivedComment"))),
                        ("CQE / DEV reviewed", _format_signoff(cqe_staff.get("reviewedName"), cqe_staff.get("reviewedDate"), cqe_staff.get("reviewedComment"))),
                        ("CQE / DEV manager", _format_signoff(cqe_staff.get("managerName"), cqe_staff.get("managerDate"), cqe_staff.get("comment"))),
                        ("FGM", _format_signoff(fgm.get("name"), fgm.get("date") or record.fgm_signed_at, fgm.get("comment") or record.fgm_comment)),
                        ("VP", _format_signoff(vp.get("name"), vp.get("date") or record.vp_signed_at, vp.get("comment") or record.vp_comment)),
                    ],
                ),
                (
                    "Part 3.2 JNHK / customer",
                    [
                        ("Request from requester", _yes_no_label(record.part32_request_from_requester)),
                        (
                            "JNHK inform date",
                            _normalize_text(record.part32_jnhk_inform_date or record.part32_inform_to_jnhk_date) or "-",
                        ),
                        ("JNHK G-PCN result", _humanize(record.part32_gpcn_approved_result)),
                        ("JNHK result", _humanize(record.jnhk_result)),
                        ("JNHK remark", _normalize_text(record.part32_jnhk_remark) or _normalize_text(record.jnhk_comment) or _normalize_text(jnhk.get("remark")) or "-"),
                        ("Customer approval status", _humanize(record.customer_approval_status)),
                        ("Customer approval reference", _normalize_text(record.customer_approval_reference) or "-"),
                        ("Customer approval date", _normalize_text(record.customer_approval_date) or "-"),
                        ("Customer approval comment", _normalize_text(record.customer_approval_comment) or "-"),
                    ],
                ),
                (
                    "References",
                    [
                        ("Part 3 attachments", _format_attachments(record, {"jnhk_approval", "customer_approval"})),
                    ],
                ),
            ]
        )
    else:
        cqe_dev = part4_signoff.get("cqeDev") if isinstance(part4_signoff, dict) else {}
        requester = part4_signoff.get("requester") if isinstance(part4_signoff, dict) else {}
        section_reviewed = part4_signoff.get("sectionReviewed") if isinstance(part4_signoff, dict) else {}
        section_approved = part4_signoff.get("sectionApproved") if isinstance(part4_signoff, dict) else {}
        if not isinstance(cqe_dev, dict):
            cqe_dev = {}
        if not isinstance(requester, dict):
            requester = {}
        if not isinstance(section_reviewed, dict):
            section_reviewed = {}
        if not isinstance(section_approved, dict):
            section_approved = {}

        followups = []
        for followup in record.followups or []:
            line = " / ".join(
                value
                for value in (
                    _normalize_text(followup.item_type),
                    _normalize_text(followup.status),
                    _normalize_text(followup.due_date),
                    _normalize_text(followup.comment),
                )
                if value
            )
            if line:
                followups.append(line)

        sections.extend(
            [
                (
                    "Part 4 closure result",
                    [
                        ("Changes implement date for traceability", _normalize_text(record.closure_traceability_detail) or "-"),
                        ("Documents updated", _normalize_text(record.closure_documents_updated_detail) or "-"),
                        ("Customer approval result", _yes_no_label(record.closure_customer_approval_result)),
                        ("Customer approval detail", _normalize_text(record.closure_customer_approval_detail) or "-"),
                        ("Monitoring result required", _yes_no_label(record.closure_monitoring_result_required)),
                        ("Monitoring result detail", _normalize_text(record.closure_monitoring_result_detail) or "-"),
                        ("Follow-up / audit result required", _yes_no_label(record.closure_followup_audit_required)),
                        ("Follow-up / audit detail", _normalize_text(record.closure_followup_audit_detail) or "-"),
                        ("QA close-out status", _humanize(record.qa_closeout_status)),
                        ("QA close-out comment", _normalize_text(record.qa_closeout_comment) or "-"),
                        ("QA close-out completed at", _normalize_text(record.qa_closeout_completed_at) or "-"),
                        ("QA close-out completed by", _normalize_text(record.qa_closeout_completed_by) or "-"),
                    ],
                ),
                (
                    "Part 4 sign-off",
                    [
                        ("Requester", _format_signoff(requester.get("name"), requester.get("issueDate"))),
                        ("Section requester reviewed", _format_signoff(section_reviewed.get("name"), section_reviewed.get("issueDate"))),
                        ("Section requester approved", _format_signoff(section_approved.get("name"), section_approved.get("issueDate"))),
                        ("CQE / DEV judgement received", _format_signoff(cqe_dev.get("judgementReceivedName"), cqe_dev.get("judgementIssueDate"))),
                        ("CQE / DEV reviewed", _format_signoff(cqe_dev.get("reviewedName"), cqe_dev.get("reviewedIssueDate"))),
                        ("CQE / DEV manager", _format_signoff(cqe_dev.get("managerName"), cqe_dev.get("managerIssueDate"))),
                    ],
                ),
                (
                    "Follow-up summary",
                    [
                        ("Follow-ups", "\n".join(followups) if followups else "-"),
                        ("Attachments", _format_attachments(record)),
                    ],
                ),
            ]
        )

    return sections


def _build_current_form_sections(record: InternalChangeRequest) -> list[tuple[str, list[tuple[str, str]]]]:
    sections: list[tuple[str, list[tuple[str, str]]]] = []
    first = True
    for part_key in _build_reached_part_keys(record):
        part_sections = _build_part_sections(record, part_key)
        if first:
            sections.extend(part_sections)
            first = False
            continue
        sections.extend(section for section in part_sections if section[0] != "Document overview")
    return sections


def _build_part_report_pdf(title: str, subtitle: str, sections: list[tuple[str, list[tuple[str, str]]]]) -> bytes:
    buffer = BytesIO()
    pdf = canvas.Canvas(buffer, pagesize=A4)
    width, height = A4
    margin = 18 * mm
    y = height - margin

    def ensure_space(lines_needed: int = 1):
        nonlocal y
        required = lines_needed * 12
        if y - required < margin:
            pdf.showPage()
            y = height - margin

    pdf.setTitle(title)
    pdf.setFont("Helvetica-Bold", 16)
    pdf.drawString(margin, y, title)
    y -= 18
    pdf.setFont("Helvetica", 10)
    for line in _wrap_text_lines(subtitle, width=100):
        ensure_space(1)
        pdf.drawString(margin, y, line)
        y -= 12
    y -= 6

    for section_title, rows in sections:
        ensure_space(2)
        pdf.setFont("Helvetica-Bold", 12)
        pdf.drawString(margin, y, section_title)
        y -= 14
        for label, value in rows:
            value_lines = _wrap_text_lines(value, width=92)
            ensure_space(len(value_lines) + 1)
            pdf.setFont("Helvetica-Bold", 10)
            pdf.drawString(margin, y, f"{label}:")
            y -= 12
            pdf.setFont("Helvetica", 10)
            for line in value_lines:
                ensure_space(1)
                pdf.drawString(margin + 10, y, line or "-")
                y -= 11
            y -= 3
        y -= 5

    pdf.save()
    buffer.seek(0)
    return buffer.read()


def generate_internal_change_pdf(record: InternalChangeRequest) -> bytes:
    customer_meta = _load_json_field(record.customer_form_meta, {})
    reached_parts = _build_reached_part_keys(record)
    reached_labels = ", ".join(
        PART_TITLES.get(part_key, part_key).split(" - ", 1)[0]
        for part_key in reached_parts
    )
    subtitle = (
        f"Document No.: {_normalize_text(record.doc_no) or f'ICR-{record.id}'}\n"
        f"PCN No.: {_normalize_text(customer_meta.get('pcnNo')) or _normalize_text(record.doc_no) or '-'}\n"
        f"Included scope: {reached_labels}"
    )
    return _build_part_report_pdf(
        "Internal Change Request Form",
        subtitle,
        _build_current_form_sections(record),
    )
