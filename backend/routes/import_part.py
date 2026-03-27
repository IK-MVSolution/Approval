import mimetypes
import os
import uuid
from datetime import datetime
import json
from typing import Dict, List, Optional

from flask import Blueprint, jsonify, request, current_app, render_template

from extensions import db
from models import (
    ImportPartAction,
    ImportPartDocument,
    ImportPartItem,
    ImportPartRelatedAck,
    Notification,
    User,
)
from routes.auth import token_required
from utils.email_utils import schedule_email_notification
from utils.audit import record_audit_log
from utils.runtime_urls import default_frontend_base_url

from modules.import_part.handlers import (
    handle_manager_forward,
    handle_related_acknowledge,
    handle_qa_staff_or_head_review,
    handle_qa_chief_approve,
)
from modules.import_part.actions import ACTION_DEFINITIONS
from modules.import_part.payload_utils import pick_payload_value

import_part_bp = Blueprint("import_part", __name__)

IMPORT_PART_SECTION_OPTIONS = [
    "ADM",
    "DEV",
    "ENG1",
    "ENG2",
    "MCA",
    "MFG1",
    "MFG2",
    "POS",
    "PQS",
    "QA",
    "QE",
    "SHE",
]
IMPORT_PART_CUSTOMER_OPTIONS = ["Seagate", "WDC"]
SECTION_ROLE_CANDIDATES = {
    "MFG1": ["mfg1_manager"],
    "MFG2": ["mfg2_manager"],
    "ENG1": ["eng1_manager"],
    "ENG2": ["eng2_manager"],
    "QA": ["qa_section_manager", "qa_head", "qa_manager", "qa_mgr"],
    "QE": ["qe_manager"],
    "DEV": ["dev_manager"],
    "MCA": ["mca_manager"],
    # Keep both spellings for backward compatibility in existing user setup.
    "PQS": ["pqs_manager", "pos_manager"],
}


def _serialize_user_candidate(user: User) -> dict:
    return {
        "name": (user.name or "").strip(),
        "email": (user.email or "").strip(),
        "role": (user.role or "").strip(),
        "systemRole": (user.system_role or "").strip(),
        "department": (user.department or "").strip(),
        "position": (user.position or "").strip(),
    }


def _build_import_part_options() -> dict:
    users = User.query.order_by(User.name.asc(), User.email.asc()).all()

    candidate_buckets = {
        "chiefCandidates": [],
        "managerCandidates": [],
        "qaChiefCandidates": [],
        "qaManagerCandidates": [],
    }
    seen_by_bucket = {key: set() for key in candidate_buckets}

    def _append(bucket_key: str, user: User) -> None:
        email = (user.email or "").strip().lower()
        if not email or email in seen_by_bucket[bucket_key]:
            return
        seen_by_bucket[bucket_key].add(email)
        candidate_buckets[bucket_key].append(_serialize_user_candidate(user))

    for user in users:
        role_tokens = _user_role_tokens(user)
        if not role_tokens:
            continue

        if "chief" in role_tokens:
            _append("chiefCandidates", user)
        if "manager" in role_tokens:
            _append("managerCandidates", user)
        if role_tokens & {"qa_head", "qa_chief", "qa_section_manager"}:
            _append("qaChiefCandidates", user)
        if role_tokens & {"qa_mgr", "qa_manager"}:
            _append("qaManagerCandidates", user)

    return {
        "sections": IMPORT_PART_SECTION_OPTIONS,
        "customers": IMPORT_PART_CUSTOMER_OPTIONS,
        **candidate_buckets,
    }


def _dashboard_bucket(status: Optional[str], current_step: Optional[str]) -> str:
    normalized_status = (status or "").strip().lower()
    normalized_step = (current_step or "").strip().lower()

    if normalized_status in {"qa_approved", "completed"}:
        return "qaApproved"
    if normalized_status == "qa_rejected" or "reject" in normalized_status:
        return "qaRejected"
    if normalized_status == "section_approved" or normalized_step == "related_ack_review":
        return "sectionApproved"
    if normalized_status == "acknowledging":
        return "acknowledging"
    if normalized_status == "qa_reviewed" or normalized_step in {"qa_chief_review", "qa_mgr_review"}:
        return "qaReviewed"
    return "pending"


def _serialize_dashboard_record(doc: ImportPartDocument) -> dict:
    payload = doc.to_dict()
    first_item = (payload.get("items") or [{}])[0] if payload.get("items") else {}
    return {
        "id": payload.get("id"),
        "docNo": payload.get("docNo"),
        "customer": payload.get("customer"),
        "partName": payload.get("partName"),
        "partDetail": payload.get("partDetail"),
        "partPhoto": first_item.get("photo") or payload.get("photo"),
        "itemCount": payload.get("itemCount") or 0,
        "location": payload.get("location"),
        "requesterName": payload.get("requesterName"),
        "requesterEmail": payload.get("requesterEmail"),
        "requesterSection": payload.get("requesterSection"),
        "importDate": payload.get("importDate"),
        "evaluationResult": payload.get("evaluationResult") or payload.get("qaHeadResult"),
        "approvedDate": payload.get("approvedAt") or payload.get("completedAt") or payload.get("qaMgrDecidedAt"),
        "status": payload.get("status"),
        "currentStep": payload.get("currentStep"),
        "updatedAt": payload.get("updatedAt"),
    }


def _generate_doc_no() -> str:
    prefix = datetime.utcnow().strftime("CI-%Y%m")
    last_doc = (
        ImportPartDocument.query.filter(ImportPartDocument.doc_no.like(f"{prefix}-%"))
        .order_by(ImportPartDocument.doc_no.desc())
        .first()
    )
    if last_doc:
        try:
            last_seq = int(last_doc.doc_no.split("-")[-1])
        except (ValueError, IndexError):
            last_seq = 0
    else:
        last_seq = 0
    return f"{prefix}-{last_seq + 1:03d}"


def _create_notifications(
    document: ImportPartDocument,
    roles: List[str],
    message: str,
    *,
    extra_emails: Optional[List[str]] = None,
) -> None:
    if not roles and not extra_emails:
        return

    title = f"[ImportPart] {document.doc_no}"
    sent_emails = set()

    def _build_notification_email_payload(recipient_email: str) -> tuple[Optional[str], Optional[List[dict]]]:
        normalized = (recipient_email or "").strip().lower()
        requester_email = (document.requester_email or "").strip().lower()
        is_requester = bool(normalized) and normalized == requester_email
        frontend_url = _get_frontend_url()
        if not frontend_url:
            return None, None

        view_url = (
            f"{frontend_url}/forms/import-cleanroom/my-requests"
            if is_requester
            else f"{frontend_url}/forms/import-cleanroom/from-review/{document.id}"
        )

        approve_action = None
        if normalized and any(
            (entry.recipient_email or "").strip().lower() == normalized
            and _normalize_role(entry.status) != "acknowledged"
            for entry in (document.related_ack_entries or [])
        ):
            approve_action = "related_acknowledge"

        photo_path = document.photo
        if not photo_path and document.items:
            first_item = document.items[0]
            photo_path = getattr(first_item, "photo", None)

        photo_asset = _build_inline_photo_asset(photo_path)
        photo_url = _to_public_asset_url(photo_path)
        photo_src = photo_asset["src"] if photo_asset else photo_url
        attachments = [photo_asset["attachment"]] if photo_asset else None

        html_body = render_template(
            "email/import_part_notification.html",
            document=document,
            message=message,
            is_requester=is_requester,
            approve_action=approve_action,
            approve_url=None,
            view_url=view_url,
            photo_src=photo_src,
            photo_url=photo_url,
        )
        return html_body, attachments

    def _record(email: str) -> None:
        normalized = (email or "").strip()
        if not normalized:
            return
        key = normalized.lower()
        if key in sent_emails:
            return
        sent_emails.add(key)
        notification = Notification(
            user_email=key,
            title=title,
            message=message,
        )
        db.session.add(notification)
        try:
            html_body = None
            attachments = None
            try:
                html_body, attachments = _build_notification_email_payload(normalized)
            except Exception as render_error:
                current_app.logger.warning(
                    "Render import-part notification email template failed for %s: %s",
                    document.doc_no,
                    render_error,
                )
            schedule_email_notification(
                normalized,
                title,
                message,
                html_body=html_body,
                attachments=attachments,
            )
        except Exception as error:
            current_app.logger.warning(
                "Failed to send import-part notification email to %s: %s",
                normalized,
                error,
            )

    if roles:
        for email in _emails_for_roles(roles):
            _record(email)
    if extra_emails:
        for email in extra_emails:
            _record(email)


def _get_frontend_url() -> str:
    return (
        current_app.config.get("FRONTEND_URL")
        or current_app.config.get("FRONTEND_BASE_URL")
        or default_frontend_base_url()
    ).rstrip("/")


def _get_public_api_url() -> str:
    configured = (
        current_app.config.get("PUBLIC_API_URL")
        or current_app.config.get("FRONTEND_URL")
        or current_app.config.get("FRONTEND_BASE_URL")
        or ""
    )
    configured = str(configured or "").strip().rstrip("/")
    if configured:
        return configured
    if request:
        return request.url_root.rstrip("/")
    return ""


def _to_public_asset_url(raw_path: Optional[str]) -> Optional[str]:
    value = str(raw_path or "").strip()
    if not value:
        return None
    if value.startswith("http://") or value.startswith("https://"):
        return value
    base = _get_public_api_url()
    if not base:
        return value
    if value.startswith("/"):
        return f"{base}{value}"
    return f"{base}/{value}"


def _build_inline_photo_asset(raw_path: Optional[str]) -> Optional[dict]:
    value = str(raw_path or "").strip()
    if not value or not value.startswith("/uploads/"):
        return None

    absolute_path = os.path.abspath(os.path.join(current_app.root_path, value.lstrip("/")))
    if not os.path.isfile(absolute_path):
        return None

    cid = f"import-part-photo-{uuid.uuid4().hex}"
    filename = os.path.basename(absolute_path)
    mimetype = mimetypes.guess_type(filename)[0] or "application/octet-stream"
    return {
        "src": f"cid:{cid}",
        "attachment": {
            "path": absolute_path,
            "name": filename,
            "mimetype": mimetype,
            "disposition": "inline",
            "headers": {
                "Content-ID": f"<{cid}>",
                "X-Attachment-Id": cid,
            },
        },
    }


def _dedupe_emails(emails: List[str]) -> List[str]:
    seen = set()
    result = []
    for email in emails:
        value = str(email or "").strip()
        if not value:
            continue
        key = value.lower()
        if key in seen:
            continue
        seen.add(key)
        result.append(value)
    return result


def _collect_result_cc_emails(document: ImportPartDocument) -> List[str]:
    related_entry_emails = [entry.recipient_email for entry in (document.related_ack_entries or []) if entry.recipient_email]
    role_emails = _emails_for_roles(["manager", "chief", "qa_head", "qa_mgr", "qa_manager", "qa_section_manager"])
    explicit = [
        document.chief_email,
        document.manager_email,
        document.qa_chief_email,
        document.qa_mgr_email,
    ]
    requester = (document.requester_email or "").strip().lower()
    cc_list = _dedupe_emails(related_entry_emails + role_emails + explicit)
    if requester:
        cc_list = [email for email in cc_list if email.strip().lower() != requester]
    return cc_list


def _send_import_part_result_email(document: ImportPartDocument, is_approved: bool) -> None:
    requester_email = (document.requester_email or "").strip()
    if not requester_email:
        current_app.logger.warning(
            "Skip import-part result email because requester email is missing for %s",
            document.doc_no,
        )
        return

    frontend_url = _get_frontend_url()
    dashboard_url = f"{frontend_url}/dashboard"
    detail_url = f"{frontend_url}/forms/import-cleanroom/my-requests"
    evaluated_result = "PASS" if is_approved else "Not PASS"
    approved_date = (
        (document.qa_mgr_decided_at or document.updated_at or datetime.utcnow())
        .strftime("%d/%m/%Y")
    )
    subject = (
        f"The approval material bring into cleanroom [{document.doc_no}]"
        if is_approved
        else f"The UNAPPROVED material bring into cleanroom [{document.doc_no}]"
    )
    body = (
        f"Document no.: {document.doc_no}\n"
        f"Status: {'Approved' if is_approved else 'Unapproved'}\n"
        f"Requester: {document.requester_name or '-'}\n"
        f"Part: {document.part_name or '-'}\n"
        f"Location: {document.location or '-'}\n"
        f"Evaluation result: {evaluated_result}\n"
        f"Approved date: {approved_date}\n"
        f"Dashboard: {dashboard_url}\n"
        f"Detail: {detail_url}\n"
    )

    reason = (document.qa_mgr_comment or document.qa_head_remark or "").strip()
    photo_asset = _build_inline_photo_asset(document.photo)
    photo_url = _to_public_asset_url(document.photo)
    photo_src = photo_asset["src"] if photo_asset else photo_url
    html_body = None
    attachments = [photo_asset["attachment"]] if photo_asset else None
    try:
        html_body = render_template(
            "email/import_part_result_notification.html",
            document=document,
            is_approved=is_approved,
            dashboard_url=dashboard_url,
            detail_url=detail_url,
            evaluated_result=evaluated_result,
            approved_date=approved_date,
            reason=reason,
            photo_src=photo_src,
            photo_url=photo_url,
        )
    except Exception as error:
        current_app.logger.warning(
            "Render import-part result email template failed for %s: %s",
            document.doc_no,
            error,
        )

    try:
        schedule_email_notification(
            requester_email,
            subject,
            body,
            html_body=html_body,
            attachments=attachments,
            cc_emails=_collect_result_cc_emails(document),
        )
    except Exception as error:
        current_app.logger.warning(
            "Failed to send import-part result email for %s: %s",
            document.doc_no,
            error,
        )


def _normalize_sections(raw_sections: Optional[List[str]]) -> List[str]:
    if not raw_sections:
        return []
    normalized = []
    for value in raw_sections:
        section = str(value or "").strip().upper()
        if section and section not in normalized:
            normalized.append(section)
    return normalized


def _normalize_role(value: Optional[str]) -> str:
    return str(value or "").strip().lower().replace(" ", "_")


def _normalize_section_code(value: Optional[str]) -> str:
    return str(value or "").strip().upper().replace(" ", "")


def _section_manager_tokens(section_code: Optional[str]) -> set[str]:
    section = _normalize_section_code(section_code)
    if not section:
        return set()
    if section in {"PQS", "POS"}:
        return {"pqs_manager", "pos_manager"}
    return {f"{section.lower()}_manager"}


def _derived_user_role_tokens(user: User) -> set[str]:
    role = _normalize_role(getattr(user, "role", None))
    system_role = _normalize_role(getattr(user, "system_role", None))
    department = _normalize_section_code(getattr(user, "department", None))
    position = _normalize_role(getattr(user, "position", None))

    # Import Part workflow should honor the explicit business role first.
    # `system_role` is only a fallback for older user records where `role` is blank.
    effective_role = role or system_role
    approval_enabled = effective_role in {"approver", "admin"}

    tokens = {effective_role} if effective_role else set()

    if position == "chief" and approval_enabled:
        tokens.add("chief")

    manager_like = position == "manager" or "general_manager" in position
    if manager_like and approval_enabled:
        tokens.add("manager")
        tokens.update(_section_manager_tokens(department))

    if position in {"qa_head", "qa_chief", "qa_section_manager"} and approval_enabled:
        tokens.update({"qa_head", "qa_chief", "qa_section_manager"})
    if position in {"qa_mgr", "qa_manager"} and approval_enabled:
        tokens.update({"qa_mgr", "qa_manager", "manager"})
        tokens.update(_section_manager_tokens(department or "QA"))

    if department == "QA":
        if position == "chief" and approval_enabled:
            tokens.update({"qa_head", "qa_chief", "qa_section_manager"})
        elif manager_like and approval_enabled:
            tokens.update({"qa_mgr", "qa_manager"})
            tokens.update(_section_manager_tokens("QA"))
        else:
            tokens.update({"qa", "qa_staff"})

    return {token for token in tokens if token}


def _first_matching_role_token(tokens: set[str], candidates: List[str]) -> Optional[str]:
    normalized_candidates = [_normalize_role(candidate) for candidate in candidates if candidate]
    for candidate in normalized_candidates:
        if candidate in tokens:
            return candidate
    return None


def _user_role_tokens(user: User) -> set[str]:
    return _derived_user_role_tokens(user)


def _emails_for_roles(roles: List[str]) -> List[str]:
    if not roles:
        return []
    normalized_roles = {_normalize_role(role) for role in roles if role}
    if not normalized_roles:
        return []
    users = User.query.all()
    emails = []
    for user in users:
        user_roles = _user_role_tokens(user)
        if normalized_roles & user_roles and user.email:
            emails.append(user.email.strip())
    # stable dedupe while keeping first order
    seen = set()
    deduped = []
    for email in emails:
        key = email.lower()
        if key in seen:
            continue
        seen.add(key)
        deduped.append(email)
    return deduped


def _refresh_related_ack_entries(document: ImportPartDocument) -> List[ImportPartRelatedAck]:
    sections = _normalize_sections(document.to_dict().get("relatedSections") or [])
    existing = {
        (entry.section_code or "").upper(): entry
        for entry in (document.related_ack_entries or [])
        if entry.section_code
    }
    now = datetime.utcnow()
    kept_keys = set()

    for section in sections:
        recipient_roles = SECTION_ROLE_CANDIDATES.get(section, [f"{section.lower()}_manager"])
        recipient_emails = _emails_for_roles(recipient_roles)
        if not recipient_emails:
            continue
        for email in recipient_emails:
            key = (section, email.lower())
            kept_keys.add(key)
            match = None
            for entry in (document.related_ack_entries or []):
                if (entry.section_code or "").upper() == section and (entry.recipient_email or "").lower() == email.lower():
                    match = entry
                    break
            if match:
                if not match.notified_at:
                    match.notified_at = now
                continue
            user = User.query.filter(User.email.ilike(email)).first()
            recipient_role = None
            if user:
                recipient_role = _first_matching_role_token(_user_role_tokens(user), recipient_roles)
                if not recipient_role:
                    recipient_role = _normalize_role(user.role) or _normalize_role(user.system_role)
            db.session.add(
                ImportPartRelatedAck(
                    document_id=document.id,
                    section_code=section,
                    recipient_email=email.lower(),
                    recipient_name=(user.name or "").strip() if user else None,
                    recipient_role=recipient_role,
                    status="pending",
                    notified_at=now,
                )
            )

    for entry in list(document.related_ack_entries or []):
        key = ((entry.section_code or "").upper(), (entry.recipient_email or "").lower())
        if key not in kept_keys:
            db.session.delete(entry)

    db.session.flush()
    return list(document.related_ack_entries or [])


def _mark_sign_timestamp(document: ImportPartDocument, action_key: str) -> None:
    now = datetime.utcnow()
    if action_key == "chief_forward":
        document.chief_approved_at = now
    elif action_key == "manager_forward":
        document.manager_approved_at = now
    elif action_key in {"qa_staff_review", "qa_head_review"}:
        document.qa_receive_at = now
    elif action_key == "qa_chief_approve":
        document.qa_chief_approved_at = now
    elif action_key in {"qa_mgr_approve", "qa_mgr_reject"}:
        document.qa_mgr_decided_at = now


def _email_matches_assignee(assignee_email: Optional[str], current_email: str) -> bool:
    normalized_assignee = str(assignee_email or "").strip().lower()
    if not normalized_assignee:
        return True
    return bool(current_email) and normalized_assignee == current_email


def _resolve_actor_role_for_action(
    action_key: str,
    current_user: User,
    document: Optional[ImportPartDocument] = None,
) -> str:
    roles = _user_role_tokens(current_user)
    if "admin" in roles:
        return "admin"

    if action_key == "chief_forward" and "chief" in roles:
        return "chief"
    if action_key == "manager_forward" and "manager" in roles:
        return "manager"
    if action_key == "qa_staff_review":
        if "qa_staff" in roles or "qa" in roles:
            return "qa_staff"
    if action_key == "qa_head_review":
        if "qa_head" in roles:
            return "qa_head"
        if "qa_section_manager" in roles:
            return "qa_section_manager"
    if action_key == "qa_chief_approve":
        if "qa_head" in roles:
            return "qa_head"
        if "qa_section_manager" in roles:
            return "qa_section_manager"
    if action_key in {"qa_mgr_approve", "qa_mgr_reject"}:
        if "qa_mgr" in roles:
            return "qa_mgr"
        if "qa_manager" in roles:
            return "qa_manager"
    if action_key == "related_acknowledge":
        related_manager_tokens = sorted(
            token
            for token in roles
            if token.endswith("_manager") and token not in {"manager", "qa_mgr", "qa_manager", "qa_section_manager"}
        )
        if document:
            current_email = str(getattr(current_user, "email", "") or "").strip().lower()
            for entry in document.related_ack_entries or []:
                if (entry.recipient_email or "").strip().lower() != current_email:
                    continue
                recipient_role = _normalize_role(getattr(entry, "recipient_role", None))
                if recipient_role:
                    return recipient_role
        if related_manager_tokens:
            return related_manager_tokens[0]
        return "related_manager"

    return (
        _normalize_role(getattr(current_user, "system_role", None))
        or _normalize_role(getattr(current_user, "role", None))
        or "approver"
    )


def _is_action_allowed_for_user(document: ImportPartDocument, action_key: str, current_user: User) -> bool:
    roles = _user_role_tokens(current_user)
    if "admin" in roles:
        return True

    step = _normalize_role(getattr(document, "current_step", None))
    status = _normalize_role(getattr(document, "status", None))
    current_email = str(getattr(current_user, "email", "") or "").strip().lower()

    if action_key == "chief_forward":
        return (
            "chief" in roles
            and step == "chief_review"
            and _email_matches_assignee(getattr(document, "chief_email", None), current_email)
        )

    if action_key == "manager_forward":
        return (
            "manager" in roles
            and step == "manager_review"
            and _email_matches_assignee(getattr(document, "manager_email", None), current_email)
        )

    if action_key == "qa_staff_review":
        return bool(roles & {"qa", "qa_staff"}) and step == "qa_staff_review"

    if action_key == "qa_head_review":
        return bool(roles & {"qa_head", "qa_section_manager"}) and step == "qa_staff_review"

    if action_key == "qa_chief_approve":
        return (
            bool(roles & {"qa_head", "qa_section_manager"})
            and step == "qa_chief_review"
            and _email_matches_assignee(getattr(document, "qa_chief_email", None), current_email)
        )

    if action_key in {"qa_mgr_approve", "qa_mgr_reject"}:
        return (
            bool(roles & {"qa_mgr", "qa_manager"})
            and step == "qa_mgr_review"
            and _email_matches_assignee(getattr(document, "qa_mgr_email", None), current_email)
        )

    if action_key == "related_acknowledge":
        if status in {"completed", "rejected", "qa_rejected"}:
            return False
        if not current_email:
            return False
        entries = list(document.related_ack_entries or [])
        return any(
            (entry.recipient_email or "").strip().lower() == current_email
            and _normalize_role(entry.status) != "acknowledged"
            for entry in entries
        )

    return False


@import_part_bp.route("/next-docno", methods=["GET"])
@token_required
def get_next_doc_no(current_user):
    return jsonify({"doc_no": _generate_doc_no()}), 200


@import_part_bp.route("/options", methods=["GET"])
@token_required
def get_import_part_options(current_user):
    return jsonify(_build_import_part_options()), 200


@import_part_bp.route("", methods=["POST"])
@token_required
def create_import_part(current_user):
    data = request.get_json() or {}
    now = datetime.utcnow()
    related_sections = _normalize_sections(data.get("relatedSections") or [])
    related_sections_json = json.dumps(related_sections, ensure_ascii=False)
    requester_name = (getattr(current_user, "name", None) or data.get("requesterName") or "").strip() or None
    requester_email = (getattr(current_user, "email", None) or data.get("requesterEmail") or "").strip().lower() or None

    doc = ImportPartDocument(
        doc_no=_generate_doc_no(),
        request_type=data.get("requestType") or "new",
        refer_doc_no=data.get("referDocNo"),
        issue_date=data.get("issueDate"),
        import_date=data.get("importDate"),
        customer=data.get("customer"),
        part_name=data.get("partName"),
        brand_maker=data.get("brandMaker"),
        model_type=data.get("modelType"),
        part_detail=data.get("partDetail"),
        reason=data.get("reason"),
        location=data.get("location"),
        photo=data.get("photo"),
        comment=data.get("comment"),
        has_msds_or_lab=data.get("hasMsdsOrLab"),
        need_inform_customer=data.get("needInformCustomer"),
        related_sections=related_sections_json,
        msds_file=data.get("msdsFile"),
        lab_file=data.get("labFile"),
        requester_name=requester_name,
        requester_email=requester_email,
        requester_section=data.get("requesterSection"),
        chief_name=data.get("chiefName"),
        chief_email=data.get("chiefEmail"),
        manager_name=data.get("managerName"),
        manager_email=data.get("managerEmail"),
        sign_requester=data.get("signRequester"),
        sign_chief=data.get("signChief"),
        sign_mgr=data.get("signMgr"),
        submit_at=now,
        status="pending",
        current_step="chief_review",
    )

    db.session.add(doc)
    db.session.flush()

    incoming_items = data.get("items")
    if isinstance(incoming_items, list):
        sequence_no = 1
        for item in incoming_items:
            if not isinstance(item, dict):
                continue
            db.session.add(
                ImportPartItem(
                    document_id=doc.id,
                    sequence_no=sequence_no,
                    part_name=item.get("partName"),
                    brand_maker=item.get("brandMaker"),
                    model_type=item.get("modelType"),
                    part_detail=item.get("partDetail"),
                    photo=item.get("photo"),
                    has_msds_or_lab=item.get("hasMsdsOrLab"),
                    msds_file=item.get("msdsFile"),
                    lab_file=item.get("labFile"),
                )
            )
            sequence_no += 1

    action = ImportPartAction(
        document_id=doc.id,
        action="requester_submit",
        actor_role="requester",
        actor_name=requester_name,
        note=data.get("comment"),
    )
    db.session.add(action)

    _create_notifications(
        doc,
        [],
        f"{requester_name or 'Requester'} ส่งคำขอ Import Part {doc.doc_no}",
        extra_emails=[doc.chief_email],
    )

    record_audit_log(
        module="import_part",
        action="requester_submit",
        actor_email=requester_email,
        actor_role="requester",
        actor_name=requester_name,
        reference=doc.doc_no,
        description=f"{requester_name or requester_email} submitted Import Part request.",
        metadata={
            "partName": doc.part_name,
            "location": doc.location,
            "importDate": doc.import_date,
        },
    )

    db.session.commit()

    return jsonify({"message": "Created", "document": doc.to_dict()}), 201


@import_part_bp.route("/<int:doc_id>/status", methods=["PATCH"])
@token_required
def update_import_part_status(current_user, doc_id: int):
    doc = ImportPartDocument.query.get(doc_id)
    if not doc:
        return jsonify({"message": "Document not found"}), 404

    payload = request.get_json() or {}
    action_key = (payload.get("action") or "").strip().lower()
    definition = ACTION_DEFINITIONS.get(action_key)
    if not definition:
        return jsonify({"message": "Unsupported action"}), 400

    if not _is_action_allowed_for_user(doc, action_key, current_user):
        return jsonify({"message": "Permission denied"}), 403

    actor_role = _resolve_actor_role_for_action(action_key, current_user, doc)
    actor_name = getattr(current_user, "name", None) or payload.get("actorName")
    actor_email = (getattr(current_user, "email", None) or "").strip().lower()
    note = payload.get("note")

    now = datetime.utcnow()

    if action_key == "manager_forward":
        return handle_manager_forward(
            doc=doc,
            payload=payload,
            action_key=action_key,
            actor_role=actor_role,
            actor_name=actor_name,
            actor_email=actor_email,
            note=note,
            now=now,
            definition=definition,
            create_notifications=_create_notifications,
            refresh_related_ack_entries=_refresh_related_ack_entries,
            mark_sign_timestamp=_mark_sign_timestamp,
            record_audit_log=record_audit_log,
        )

    if action_key == "related_acknowledge":
        return handle_related_acknowledge(
            doc=doc,
            payload=payload,
            action_key=action_key,
            actor_role=actor_role,
            actor_name=actor_name,
            actor_email=actor_email,
            note=note,
            now=now,
            record_audit_log=record_audit_log,
        )

    if action_key in {"qa_staff_review", "qa_head_review"}:
        qa_head_result = pick_payload_value(payload, "qa_head_result", "qaHeadResult")
        qa_head_remark = pick_payload_value(payload, "qa_head_remark", "qaHeadRemark")
        qa_reviewer_name = pick_payload_value(payload, "qa_reviewer_name", "qaReviewerName")
        qa_reviewer_email = payload.get("qa_reviewer_email") or actor_email
        qa_chief_name = pick_payload_value(payload, "qa_chief_name", "qaChiefName")
        qa_chief_email = pick_payload_value(payload, "qa_chief_email", "qaChiefEmail")
        qa_mgr_name = pick_payload_value(payload, "qa_mgr_name", "qaMgrName")
        qa_mgr_email = pick_payload_value(payload, "qa_mgr_email", "qaMgrEmail")
        return handle_qa_staff_or_head_review(
            doc=doc,
            payload=payload,
            action_key=action_key,
            actor_role=actor_role,
            actor_name=actor_name,
            actor_email=actor_email,
            note=note,
            now=now,
            qa_head_result=qa_head_result,
            qa_head_remark=qa_head_remark,
            qa_reviewer_name=qa_reviewer_name,
            qa_reviewer_email=qa_reviewer_email,
            qa_chief_name=qa_chief_name,
            qa_chief_email=qa_chief_email,
            qa_mgr_name=qa_mgr_name,
            qa_mgr_email=qa_mgr_email,
            definition=definition,
            create_notifications=_create_notifications,
            mark_sign_timestamp=_mark_sign_timestamp,
            record_audit_log=record_audit_log,
        )

    if action_key == "qa_chief_approve":
        return handle_qa_chief_approve(
            doc=doc,
            action_key=action_key,
            actor_role=actor_role,
            actor_name=actor_name,
            actor_email=actor_email,
            note=note,
            now=now,
            create_notifications=_create_notifications,
            mark_sign_timestamp=_mark_sign_timestamp,
            record_audit_log=record_audit_log,
        )

    for field in definition.get("fields", []):
        value = payload.get(field)
        if value is not None:
            setattr(doc, field, value)
    if "qa_mgr_result" in definition:
        doc.qa_mgr_result = definition["qa_mgr_result"]

    _mark_sign_timestamp(doc, action_key)
    doc.status = definition.get("status", doc.status)
    doc.current_step = definition.get("current_step", doc.current_step)
    if definition.get("complete"):
        doc.completed_at = now
        doc.approved_at = now
    if note:
        doc.qa_mgr_comment = note if action_key.startswith("qa_mgr") else doc.qa_mgr_comment
        doc.qa_head_remark = note if action_key == "qa_head_review" else doc.qa_head_remark

    doc.updated_at = now

    action = ImportPartAction(
        document_id=doc.id,
        action=action_key,
        actor_role=actor_role,
        actor_name=actor_name,
        note=note,
    )
    db.session.add(action)

    notify_roles = definition.get("notify_roles") or []
    extra_notify_emails = []
    for field_name in definition.get("notify_email_fields") or []:
        value = getattr(doc, field_name, None)
        if value:
            extra_notify_emails.append(value)
    if definition.get("notify_requester") and doc.requester_email:
        extra_notify_emails.append(doc.requester_email)
    if notify_roles:
        message = f"{actor_name or actor_role} ดำเนินการ {action_key} สำหรับ {doc.doc_no}"
        _create_notifications(
            doc,
            notify_roles,
            message,
            extra_emails=extra_notify_emails or None,
        )
    elif extra_notify_emails:
        message = f"{actor_name or actor_role} ดำเนินการ {action_key} สำหรับ {doc.doc_no}"
        _create_notifications(doc, [], message, extra_emails=extra_notify_emails)

    if action_key == "qa_mgr_approve":
        _send_import_part_result_email(doc, is_approved=True)
    elif action_key == "qa_mgr_reject":
        _send_import_part_result_email(doc, is_approved=False)

    record_audit_log(
        module="import_part",
        action=action_key,
        actor_email=(actor_email or actor_name or actor_role or "").strip() or None,
        actor_role=actor_role,
        actor_name=actor_name,
        reference=doc.doc_no,
        description=f"{actor_name or actor_role or 'Unknown'} performed {action_key} on {doc.doc_no}",
        metadata={k: payload.get(k) for k in ["note", "qa_head_result", "qa_mgr_comment", "qa_mgr_result"] if payload.get(k) is not None},
    )

    db.session.commit()

    return jsonify({"message": "Updated", "document": doc.to_dict()}), 200


@import_part_bp.route("/all", methods=["GET"])
@token_required
def list_import_part_documents(current_user):
    documents = ImportPartDocument.query.order_by(ImportPartDocument.created_at.desc()).all()
    return jsonify({"documents": [doc.to_dict() for doc in documents]}), 200


@import_part_bp.route("/dashboard", methods=["GET"])
@token_required
def get_import_part_dashboard(current_user):
    raw_limit = request.args.get("limit", default=200, type=int)
    limit = raw_limit if isinstance(raw_limit, int) else 200
    if limit <= 0:
        limit = 200
    limit = min(limit, 500)

    all_docs = ImportPartDocument.query.order_by(ImportPartDocument.updated_at.desc(), ImportPartDocument.created_at.desc()).all()

    summary = {
        "pendingCount": 0,
        "sectionApprovedCount": 0,
        "acknowledgingCount": 0,
        "qaReviewedCount": 0,
        "qaApprovedCount": 0,
        "qaRejectedCount": 0,
    }
    bucket_to_summary_key = {
        "pending": "pendingCount",
        "sectionApproved": "sectionApprovedCount",
        "acknowledging": "acknowledgingCount",
        "qaReviewed": "qaReviewedCount",
        "qaApproved": "qaApprovedCount",
        "qaRejected": "qaRejectedCount",
    }

    for doc in all_docs:
        bucket = _dashboard_bucket(getattr(doc, "status", None), getattr(doc, "current_step", None))
        summary_key = bucket_to_summary_key.get(bucket)
        if summary_key:
            summary[summary_key] += 1

    records = [_serialize_dashboard_record(doc) for doc in all_docs[:limit]]

    return jsonify({"summary": summary, "records": records}), 200


@import_part_bp.route("/approved", methods=["GET"])
@token_required
def list_approved_import_part_documents(current_user):
    approved_statuses = ["completed", "qa_approved"]
    documents = (
        ImportPartDocument.query.filter(ImportPartDocument.status.in_(approved_statuses))
        .order_by(ImportPartDocument.completed_at.desc(), ImportPartDocument.updated_at.desc())
        .all()
    )
    return jsonify({"documents": [doc.to_dict() for doc in documents]}), 200


@import_part_bp.route("/<int:doc_id>", methods=["GET"])
@token_required
def get_import_part_document(current_user, doc_id: int):
    doc = ImportPartDocument.query.get(doc_id)
    if not doc:
        return jsonify({"message": "Document not found"}), 404
    return jsonify(doc.to_dict()), 200
