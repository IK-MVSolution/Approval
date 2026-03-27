import csv
import copy
import html
import io
import json
import os
import re
import threading
import time
from collections import defaultdict
from datetime import datetime, timedelta
from typing import Any

from flask import Blueprint, Response, current_app, jsonify, render_template, request
from markupsafe import Markup, escape
from sqlalchemy import func, or_, and_
from sqlalchemy.exc import IntegrityError, OperationalError

from extensions import db
from models import (
    InternalChangeRequest,
    InternalChangeRelatedDocument,
    InternalChangeAttachment,
    InternalChangeApproval,
    InternalChangeFollowUp,
    Notification,
    User,
    AuditLog,
    FlowAccessRule,
)
from utils.audit import record_audit_log
from utils.email_utils import schedule_email_notification
from utils.internal_change_pdf import generate_internal_change_pdf
from utils.image_utils import normalize_image_data_url, store_upload_bytes
from utils.part32_excel import build_part32_workbook, parse_part32_workbook
from utils.runtime_urls import default_frontend_base_url
from modules.internal_change import InternalChangeService, InternalChangeServiceError
from observability import report_health_status
from routes.auth import token_required
try:
    from reportlab.lib.pagesizes import A4
    from reportlab.lib.units import mm
    from reportlab.pdfgen import canvas

    REPORTLAB_AVAILABLE = True
except ImportError:
    REPORTLAB_AVAILABLE = False


internal_change_bp = Blueprint("internal_change", __name__)
internal_change_service = InternalChangeService()
CREATE_RETRY_LIMIT = 3
CREATE_RETRY_DELAY = 0.05
CQE_ROLE_DEPARTMENTS = {"qe", "dev", "qa/qe", "qaqe"}
GENERIC_SYSTEM_ROLES = {"user", "approver", "reviewer"}
INTERNAL_CHANGE_ACCESS_ROLE_HINTS = {
    "pcn_coordinator": ("pcnadmin", "pcncoordinator", "part3.2", "part32"),
    "jnhk": ("jnhk",),
}
INTERNAL_CHANGE_ROLE_EQUIVALENTS = {
    "jnhk": {"jnhk", "pcn_coordinator"},
    "pcn_coordinator": {"pcn_coordinator", "jnhk"},
}


@internal_change_bp.get("/route-users")
@token_required
def list_route_users(current_user):
    # allow any authenticated user to build routing (requester fills route plan)
    # include all users with email; some sections (e.g. DEV) may not be marked as approver in system_role
    users = User.query.order_by(User.name.asc()).all()
    return (
        jsonify(
            {
                "users": [
                    {
                        "id": u.id,
                        "name": u.name,
                        "email": u.email,
                        "department": u.department,
                        "position": u.position,
                        "role": u.role,
                        "systemRole": u.system_role,
                    }
                    for u in users
                    if (u.email or "").strip()
                ]
            }
        ),
        200,
    )


@internal_change_bp.errorhandler(InternalChangeServiceError)
def handle_internal_change_error(error):
    current_app = None
    try:
        from flask import current_app as flask_current_app

        current_app = flask_current_app
    except Exception:
        current_app = None
    if current_app:
        current_app.logger.error("Internal change service error: %s", error)
    return jsonify({"status": "error", "message": str(error)}), 503


APPROVAL_FLOW = [
    {"step_key": "chief_review", "label": "Chief approval", "role": "chief"},
    {"step_key": "request_manager_review", "label": "Request section manager", "role": "manager"},
    {"step_key": "dom_review", "label": "DGM approval", "role": "dgm"},
    {"step_key": "j_coordinator_review", "label": "J Coordinator approval", "role": "j_coordinator"},
    {"step_key": "related_manager_review", "label": "Related section managers", "role": "related_manager", "optional": True},
    {"step_key": "cqe_review", "label": "CQE/QE/DEV review", "role": "cqe"},
    {"step_key": "cqe_chief_review", "label": "CQE/DEV Chief approval", "role": "cqe_chief"},
    {"step_key": "cqe_manager_review", "label": "CQE/DEV Manager approval", "role": "cqe_manager"},
    {
        "step_key": "exec_fgm_review",
        "label": "Factory GM approval",
        "role": "fgm",
    },
    {
        "step_key": "exec_vp_review",
        "label": "VP approval",
        "role": "vp",
    },
    {
        "step_key": "jnhk_liaison",
        "label": "PCN / JNHK coordination",
        "role": "jnhk",
        "requires_field": {"field": "jnhk_approval", "value": "need"},
    },
    {
        "step_key": "customer_approval",
        "label": "Customer approval (CQE/DEV)",
        "role": "cqe",
        "requires_field": {"field": "customer_approval_required", "value": True},
    },
    {"step_key": "qa_closeout", "label": "QA close-out", "role": "qa"},
]

PHASE_APPROVAL_STEPS = {
    "request": {"chief_review", "request_manager_review", "dom_review", "j_coordinator_review", "related_manager_review"},
    "implement": {"chief_review", "request_manager_review", "dom_review", "j_coordinator_review", "related_manager_review"},
    "review": {
        "cqe_review",
        "cqe_chief_review",
        "cqe_manager_review",
        "exec_fgm_review",
        "exec_vp_review",
        "jnhk_liaison",
        "customer_approval",
    },
    "closure": {
        "chief_review",
        "request_manager_review",
        "dom_review",
        "j_coordinator_review",
        "cqe_review",
        "cqe_chief_review",
        "cqe_manager_review",
    },
}

REQUEST_LOOP_STEPS = ("chief_review", "request_manager_review", "dom_review", "j_coordinator_review", "related_manager_review")
REQUEST_SECTION_STEPS = ("chief_review", "request_manager_review", "dom_review", "j_coordinator_review")
REVIEW_STEPS = (
    "cqe_review",
    "cqe_chief_review",
    "cqe_manager_review",
    "exec_fgm_review",
    "exec_vp_review",
    "jnhk_liaison",
    "customer_approval",
)
CLOSURE_CQE_STEPS = ("cqe_review", "cqe_chief_review", "cqe_manager_review")

APPROVAL_STEP_LABELS = {step["step_key"]: step["label"] for step in APPROVAL_FLOW}
APPROVAL_STEP_LABELS.update(
    {
        "request_complete": "Request phase completed",
        "review_ready": "Review ready",
        "requester_review_routing": "Requester review routing / notification",
        "review_complete": "Review completed",
        "requester_revision": "Requester revision",
        "implement_submitted": "Implement submitted",
        "closure_submitted": "Result submitted",
        "jnhk_submitted": "JNHK submitted",
        "jnhk_result_recorded": "JNHK result recorded",
        "completed": "Completed",
        "cancelled": "Cancelled",
        "rejected": "Rejected",
    }
)

PROCESS_NOTICE_PARTS = (
    {
        "key": "part1",
        "short": "PART 1",
        "label": "Part 1 : Initial change request and Preliminary Impact or concerned Assessment",
        "label_html": "Part 1 : Initial change request<br />and Preliminary Impact or<br />concerned Assessment",
        "width": "280",
    },
    {
        "key": "part2",
        "short": "PART 2",
        "label": "Part 2 : Implement request change",
        "label_html": "Part 2 :<br />Implement request change",
        "width": "210",
    },
    {
        "key": "part31",
        "short": "PART 3.1",
        "label": "Part 3.1 : TNHK PCN Review result and preliminary approval",
        "label_html": "Part 3.1 : TNHK PCN Review<br />result and preliminary approval",
        "width": "250",
    },
    {
        "key": "part32",
        "short": "PART 3.2",
        "label": "Part 3.2 : Review result and final approval",
        "label_html": "Part 3.2 : Review result<br />and final approval",
        "width": "225",
    },
    {
        "key": "part4",
        "short": "PART 4",
        "label": "Part 4 : Result form and internal approval",
        "label_html": "Part 4 : Result form<br />and internal approval",
        "width": "235",
    },
)

REVIEW_FINAL_STEP_KEYS = {
    "jnhk_liaison",
    "customer_approval",
    "review_complete",
    "jnhk_submitted",
    "jnhk_result_recorded",
}

ROLE_ACTION_RULES = {
    "submit_implement_phase": {"requester", "admin"},
    "submit_closure_phase": {"requester", "admin"},
    "submit_review_routing": {"requester", "admin"},
    "delete_request": {"admin"},
    "pending_back": {
        "chief",
        "manager",
        "dgm",
        # legacy role key
        "dom",
        "j_coordinator",
        "related_manager",
        "qa",
        "cqe",
        "cqe_chief",
        "cqe_manager",
        "fgm",
        "vp",
        "admin",
    },
    "cancel_request": {"requester"},
    "submit_jnhk": {"pcn_coordinator", "admin"},
    "jnhk_result": {"pcn_coordinator", "jnhk", "admin"},
}

# Part 1 internal approval: approvers cannot "reject" the request.
# They should use "hold" (request more information) or "pending back" and the requester can cancel if needed.
NON_REJECTABLE_APPROVAL_STEP_KEYS = {
    "chief_review",
    "request_manager_review",
    "dom_review",
    "j_coordinator_review",
    "cqe_review",
    "cqe_chief_review",
    "cqe_manager_review",
}

ACKNOWLEDGE_ONLY_APPROVAL_STEP_KEYS = {
    "related_manager_review",
}

SUBMIT_ONLY_APPROVAL_STEP_KEYS = {
    "jnhk_liaison",
}

# First order_index where each role appears (for requester-level skip: don't send to steps at or below requester)
ROLE_MIN_ORDER = {}
for _idx, _step in enumerate(APPROVAL_FLOW):
    _r = (_step.get("role") or "").strip().lower()
    if _r and _r not in ROLE_MIN_ORDER:
        ROLE_MIN_ORDER[_r] = _idx


def _generate_icr_doc_no() -> str:
    """Generate running document number for Internal Change Request."""
    return internal_change_service.generate_doc_no()


def _dump_json(value: Any) -> str | None:
    return internal_change_service.dump_json(value)


def _merge_nested_json_dict(base: Any, incoming: Any) -> dict[str, Any]:
    merged = copy.deepcopy(base) if isinstance(base, dict) else {}
    if not isinstance(incoming, dict):
        return merged

    for key, value in incoming.items():
        if isinstance(value, dict) and isinstance(merged.get(key), dict):
            next_value = copy.deepcopy(merged.get(key))
            next_value.update(value)
            merged[key] = next_value
        else:
            merged[key] = value
    return merged


def _upsert_related_documents(change_request: InternalChangeRequest, documents: list[dict[str, Any]]) -> None:
    internal_change_service.upsert_related_documents(change_request, documents)


def _upsert_attachments(change_request: InternalChangeRequest, attachments: list[dict[str, Any]]) -> None:
    internal_change_service.upsert_attachments(change_request, attachments)


def _upsert_followups(change_request: InternalChangeRequest, followups: list[dict[str, Any]]) -> None:
    internal_change_service.upsert_followups(change_request, followups)


def _coerce_bool(value: Any) -> bool:
    return internal_change_service.coerce_bool(value)


def _coerce_datetime(value: Any) -> datetime | None:
    return internal_change_service.coerce_datetime(value)


def _normalize_text_key(value: Any) -> str:
    return "".join(str(value or "").strip().lower().split())


def _find_internal_change_access_rule(user: User | None) -> FlowAccessRule | None:
    if not user or not getattr(user, "id", None):
        return None
    return FlowAccessRule.query.filter_by(
        flow_key="internal-change",
        user_id=user.id,
        active=True,
    ).first()


def _derive_internal_change_roles_from_access_rule(user: User | None) -> set[str]:
    roles: set[str] = set()
    rule = _find_internal_change_access_rule(user)
    responsibility_key = _normalize_text_key(getattr(rule, "responsibility", None))
    if not responsibility_key:
        return roles

    for role, hints in INTERNAL_CHANGE_ACCESS_ROLE_HINTS.items():
        if any(hint in responsibility_key for hint in hints):
            roles.add(role)
    return roles


def _derive_internal_change_position_roles(position_key: str, department_key: str) -> set[str]:
    roles: set[str] = set()
    if "chief" in position_key:
        roles.add("chief")
    if "manager" in position_key and "generalmanager" not in position_key:
        roles.add("manager")
    if "deputygeneralmanager" in position_key or "(dgm)" in position_key or department_key == "dgm":
        roles.add("dgm")
    if "coordinator" in position_key:
        roles.add("j_coordinator")

    if department_key in CQE_ROLE_DEPARTMENTS:
        if "chief" in position_key:
            roles.add("cqe_chief")
        if "manager" in position_key:
            roles.add("cqe_manager")
        if any(token in position_key for token in ("staff", "coordinator")):
            roles.add("cqe")

    if "factorygeneralmanager" in position_key or "(fgm)" in position_key or department_key == "fgm":
        roles.add("fgm")
    if "vicepresident" in position_key or "(vp)" in position_key or department_key == "vp":
        roles.add("vp")
    return roles


def _derived_internal_change_roles_for_user(user: User | None) -> set[str]:
    roles: set[str] = set()
    if not user:
        return roles

    base_role = _normalize_role(getattr(user, "role", None))
    if base_role:
        roles.add(base_role)

    department_key = _normalize_text_key(getattr(user, "department", None))
    position_key = _normalize_text_key(getattr(user, "position", None))
    roles.update(_derive_internal_change_position_roles(position_key, department_key))
    roles.update(_derive_internal_change_roles_from_access_rule(user))

    return {role for role in roles if role}


def _derived_internal_change_roles_for_email(email: str | None, fallback_role: str | None = None) -> set[str]:
    roles: set[str] = set()
    normalized_role = _normalize_role(fallback_role)
    if normalized_role:
        roles.add(normalized_role)
    email_key = (email or "").strip().lower()
    if not email_key:
        return roles
    user = User.query.filter(func.lower(User.email) == email_key).first()
    roles.update(_derived_internal_change_roles_for_user(user))
    return {role for role in roles if role}


VALID_PHASES = {"request", "implement", "review", "closure", "completed", "cancelled"}
VALID_PHASE_STATUS = {"draft", "in_progress", "pending", "approved", "rejected", "cancelled"}

WORKFLOW_UPDATE_AUDIT_FIELDS = {"updatedBy", "updatedByEmail"}

QA_WORKFLOW_EDITABLE_FIELDS = {
    "jnhkApproval",
    "jnhkReference",
    "jnhkSentAt",
    "monitorRequired",
    "monitoringPlanNote",
    "customerApprovalRequired",
    "qaCloseoutStatus",
    "qaCloseoutComment",
    "qaCloseoutCompletedAt",
    "qaCloseoutCompletedBy",
}

CQE_REVIEW_EDITABLE_FIELDS = {
    "jnhkApproval",
    "jnhkReference",
    "jnhkSentAt",
    "monitorRequired",
    "monitoringPlanNote",
    "customerApprovalRequired",
    "qualityImpactResult",
    "qualityImpactReason",
    "informCustomerRequired",
    "informCustomerRemark",
    "monitoringRequestRequired",
    "monitoringRequestDetail",
    "followupAuditRequired",
    "followupAuditDetail",
    "customerApprovalStatus",
    "customerApprovalReference",
    "customerApprovalDate",
    "customerApprovalComment",
    "attachments",
}

APPROVER_WORKFLOW_EDITABLE_FIELDS = {
    "qa": QA_WORKFLOW_EDITABLE_FIELDS,
    "cqe": CQE_REVIEW_EDITABLE_FIELDS | {"customerFormMeta", "part3SignoffMatrix"},
    "cqe_chief": {"part3SignoffMatrix"},
    "cqe_manager": CQE_REVIEW_EDITABLE_FIELDS
    | {
        "controlRank",
        "execReviewRequired",
        "execReviewStatus",
        "part3SignoffMatrix",
    },
    "fgm": {
        "fgmComment",
        "fgmSignedAt",
        "execReviewStatus",
        "part3SignoffMatrix",
    },
    "vp": {
        "vpComment",
        "vpSignedAt",
        "execReviewStatus",
        "part3SignoffMatrix",
    },
    "jnhk": {
        "jnhkResult",
        "jnhkApprovedAt",
        "jnhkComment",
        "attachments",
    },
    "pcn_coordinator": {
        "attachments",
        "customerFormMeta",
        "jnhkResult",
        "jnhkApprovedAt",
        "jnhkComment",
        "part32RequestFromRequester",
        "part32InformToJnhkDate",
        "part32JnhkInformDate",
        "part32GpcnApprovedResult",
        "part32JnhkRemark",
        "part3SignoffMatrix",
    },
}

PART3_SIGNOFF_MATRIX_EDITABLE_FIELDS_BY_STEP = {
    "cqe_review": {
        "cqeDevStaff": {
            "receivedName",
            "receivedEmail",
            "receivedDate",
            "receivedComment",
            "reviewedName",
            "reviewedEmail",
            "managerName",
            "managerEmail",
        },
        "fgm": {"name", "email"},
        "vp": {"name", "email"},
    },
    "cqe_chief_review": {
        "cqeDevStaff": {"reviewedName", "reviewedEmail", "reviewedDate", "reviewedComment", "managerName", "managerEmail"},
        "fgm": {"name", "email"},
        "vp": {"name", "email"},
    },
    "cqe_manager_review": {
        "cqeDevStaff": {"managerName", "managerEmail", "managerDate", "comment"},
        "fgm": {"name", "email"},
        "vp": {"name", "email"},
    },
    "exec_fgm_review": {
        "fgm": {"name", "email", "date", "comment"},
        "vp": {"name", "email"},
    },
    "exec_vp_review": {
        "vp": {"name", "email", "date", "rowComment", "decision", "comment"},
    },
    "jnhk_liaison": {
        "jnhk": {
            "pcnCoordinatorName",
            "pcnCoordinatorDate",
            "ppdMgr",
            "engMgr",
            "komaMfgMgr",
            "komaPeMgr",
            "cqeMgr",
            "qaDirectorSign",
            "qaDirectorDecision",
            "remark",
        },
    },
}

PART4_SIGNOFF_EDITABLE_FIELDS_BY_STEP = {
    "chief_review": {
        "chief": {"name", "email", "issueDate", "comment"},
    },
    "request_manager_review": {
        "manager": {"name", "email", "issueDate", "comment"},
    },
    "dom_review": {
        "dgm": {"name", "email", "issueDate", "comment"},
    },
    "j_coordinator_review": {
        "jCoordinator": {"name", "email", "issueDate", "comment"},
    },
    "cqe_review": {
        "cqeDev": {"judgementReceivedName", "judgementReceivedEmail", "judgementIssueDate", "judgementComment", "reviewedName", "reviewedEmail", "managerName", "managerEmail"},
    },
    "cqe_chief_review": {
        "cqeDev": {"reviewedName", "reviewedEmail", "reviewedIssueDate", "reviewedComment"},
    },
    "cqe_manager_review": {
        "cqeDev": {"managerName", "managerEmail", "managerIssueDate", "managerComment"},
    },
}


def _normalize_phase(value: Any, default: str = "request") -> str:
    normalized = (value or "").strip().lower()
    if normalized in VALID_PHASES:
        return normalized
    return default


def _normalize_phase_status(value: Any, default: str = "draft") -> str:
    normalized = (value or "").strip().lower()
    if normalized in VALID_PHASE_STATUS:
        return normalized
    return default


def _normalize_role(value: Any) -> str:
    return (value or "").strip().lower().replace(" ", "_")


def _expand_internal_change_roles(roles: Any) -> set[str]:
    expanded: set[str] = set()
    for raw_role in roles or []:
        normalized = _normalize_role(raw_role)
        if not normalized:
            continue
        expanded.add(normalized)
        expanded.update(INTERNAL_CHANGE_ROLE_EQUIVALENTS.get(normalized, {normalized}))
    return expanded


def _internal_change_role_matches(expected_role: Any, actor_roles: Any) -> bool:
    normalized_expected = _normalize_role(expected_role)
    if not normalized_expected:
        return False
    expanded_actor_roles = _expand_internal_change_roles(actor_roles)
    if normalized_expected in expanded_actor_roles:
        return True
    return bool(INTERNAL_CHANGE_ROLE_EQUIVALENTS.get(normalized_expected, {normalized_expected}) & expanded_actor_roles)


def _editable_payload_keys_for_current_user(
    record: InternalChangeRequest,
    current_user: User,
) -> set[str] | None:
    actor_email = (getattr(current_user, "email", None) or "").strip().lower()
    requester_email = (record.requester_email or "").strip().lower()
    actor_roles = _derived_internal_change_roles_for_user(current_user)
    actionable = _actionable_approval_for_current_user(record, current_user)

    if "admin" in actor_roles:
        return None
    if actor_email and requester_email and actor_email == requester_email:
        return None
    wf_keys: set[str] = set()
    for actor_role in actor_roles:
        wf_keys.update(APPROVER_WORKFLOW_EDITABLE_FIELDS.get(actor_role, set()))
    if actionable:
        for actionable_role in _expand_internal_change_roles({_normalize_role(actionable.assignee_role)}):
            wf_keys.update(APPROVER_WORKFLOW_EDITABLE_FIELDS.get(actionable_role, set()))
    if actor_email and actor_email in _route_comment_assignee_emails(record):
        wf_keys.add("customerFormMeta")
    if actionable and actionable.step_key in PART3_SIGNOFF_MATRIX_EDITABLE_FIELDS_BY_STEP:
        wf_keys.add("part3SignoffMatrix")
    if actionable and actionable.step_key in PART4_SIGNOFF_EDITABLE_FIELDS_BY_STEP:
        wf_keys.add("part4ClosureSignoff")
    return wf_keys


def _actionable_approval_for_current_user(
    record: InternalChangeRequest,
    current_user: User,
) -> InternalChangeApproval | None:
    actor_email = (getattr(current_user, "email", None) or "").strip().lower()
    actor_roles = _derived_internal_change_roles_for_user(current_user)
    approvals = sorted(record.approvals or [], key=lambda item: item.order_index)

    def _matches(approval: InternalChangeApproval) -> bool:
        if approval.status not in {"pending", "hold"}:
            return False
        assignee_email = (approval.assignee_email or "").strip().lower()
        if assignee_email:
            return bool(actor_email and assignee_email == actor_email)
        assignee_role = _normalize_role(approval.assignee_role)
        return _internal_change_role_matches(assignee_role, actor_roles)

    matching = [approval for approval in approvals if _matches(approval)]
    for preferred_status in ("pending", "hold"):
        for approval in matching:
            if approval.status == preferred_status:
                return approval
    return None


def _filter_part3_signoff_matrix_for_current_user(
    record: InternalChangeRequest,
    current_user: User,
    incoming: Any,
) -> dict[str, Any]:
    if not isinstance(incoming, dict):
        return {}

    actionable = _actionable_approval_for_current_user(record, current_user)
    if not actionable:
        return {}

    allowed_groups = PART3_SIGNOFF_MATRIX_EDITABLE_FIELDS_BY_STEP.get(actionable.step_key, {})
    filtered: dict[str, Any] = {}
    for group_key, allowed_fields in allowed_groups.items():
        group_payload = incoming.get(group_key)
        if not isinstance(group_payload, dict):
            continue
        group_filtered = {
            field_key: group_payload[field_key]
            for field_key in allowed_fields
            if field_key in group_payload
        }
        if group_filtered:
            filtered[group_key] = group_filtered
    return filtered


def _filter_part4_signoff_for_current_user(
    record: InternalChangeRequest,
    current_user: User,
    incoming: Any,
) -> dict[str, Any]:
    if not isinstance(incoming, dict):
        return {}

    actionable = _actionable_approval_for_current_user(record, current_user)
    if not actionable:
        return {}

    allowed_groups = PART4_SIGNOFF_EDITABLE_FIELDS_BY_STEP.get(actionable.step_key, {})
    filtered: dict[str, Any] = {}
    for group_key, allowed_fields in allowed_groups.items():
        group_payload = incoming.get(group_key)
        if not isinstance(group_payload, dict):
            continue
        group_filtered = {
            field_key: group_payload[field_key]
            for field_key in allowed_fields
            if field_key in group_payload
        }
        if group_filtered:
            filtered[group_key] = group_filtered
    return filtered


def _filter_part4_signoff_for_step(step_key: str, incoming: Any) -> dict[str, Any]:
    if not isinstance(incoming, dict):
        return {}
    allowed_groups = PART4_SIGNOFF_EDITABLE_FIELDS_BY_STEP.get(step_key, {})
    filtered: dict[str, Any] = {}
    for group_key, allowed_fields in allowed_groups.items():
        group_payload = incoming.get(group_key)
        if not isinstance(group_payload, dict):
            continue
        group_filtered = {
            field_key: group_payload[field_key]
            for field_key in allowed_fields
            if field_key in group_payload
        }
        if group_filtered:
            filtered[group_key] = group_filtered
    return filtered


def _filter_part3_signoff_for_step(step_key: str, incoming: Any) -> dict[str, Any]:
    if not isinstance(incoming, dict):
        return {}
    allowed_groups = PART3_SIGNOFF_MATRIX_EDITABLE_FIELDS_BY_STEP.get(step_key, {})
    filtered: dict[str, Any] = {}
    for group_key, allowed_fields in allowed_groups.items():
        group_payload = incoming.get(group_key)
        if not isinstance(group_payload, dict):
            continue
        group_filtered = {
            field_key: group_payload[field_key]
            for field_key in allowed_fields
            if field_key in group_payload
        }
        if group_filtered:
            filtered[group_key] = group_filtered
    return filtered


def _resolve_actor_role(payload: dict[str, Any], record: InternalChangeRequest | None = None) -> str:
    actor_email = (payload.get("actorEmail") or "").strip().lower()
    role = _normalize_role(payload.get("actorRole"))
    if actor_email:
        derived_roles = _derived_internal_change_roles_for_email(actor_email, fallback_role=role)
        if derived_roles:
            if not role or role in GENERIC_SYSTEM_ROLES:
                for preferred in (
                    "admin",
                    "pcn_coordinator",
                    "jnhk",
                    "fgm",
                    "vp",
                    "cqe_manager",
                    "cqe_chief",
                    "cqe",
                    "qa",
                ):
                    if preferred in derived_roles:
                        return preferred
                return next(iter(sorted(derived_roles)))
            if role in derived_roles:
                return role
            for preferred in (
                "admin",
                "pcn_coordinator",
                "jnhk",
                "fgm",
                "vp",
                "cqe_manager",
                "cqe_chief",
                "cqe",
                "qa",
            ):
                if preferred in derived_roles:
                    return preferred
    if role:
        return role
    if record:
        requester_email = (record.requester_email or "").strip().lower()
        if actor_email and requester_email and actor_email == requester_email:
            return "requester"
    return ""


def _has_role_permission(action_key: str, actor_role: str) -> bool:
    allowed = ROLE_ACTION_RULES.get(action_key)
    if not allowed:
        return True
    if actor_role == "admin":
        return True
    return actor_role in allowed


def _allowed_steps_for_phase(phase: str | None) -> set[str]:
    return PHASE_APPROVAL_STEPS.get((phase or "").strip().lower(), set())


def _closure_requires_cqe_review(record: InternalChangeRequest) -> bool:
    signoff = _load_json_field(record.part4_closure_signoff, {})
    routing = signoff.get("cqeRouting") if isinstance(signoff, dict) else {}
    if isinstance(routing, dict):
        review_required = (routing.get("reviewRequired") or "").strip().lower()
        if review_required in {"yes", "no"}:
            return review_required == "yes"
    monitor = (record.closure_monitoring_result_required or "").strip().lower()
    followup = (record.closure_followup_audit_required or "").strip().lower()
    return monitor == "yes" or followup == "yes"


def _allowed_steps_for_record(record: InternalChangeRequest) -> set[str]:
    phase = (record.phase or "").strip().lower()
    if phase != "closure":
        return _allowed_steps_for_phase(phase)
    steps = set(REQUEST_SECTION_STEPS)
    if _closure_requires_cqe_review(record):
        steps.update(CLOSURE_CQE_STEPS)
    return steps


def _prepare_phase_loop(record: InternalChangeRequest, step_keys: tuple[str, ...]) -> str | None:
    _sync_approval_flow(record)
    target = set(step_keys)
    first_pending = None
    for approval in sorted(record.approvals, key=lambda item: item.order_index):
        if approval.step_key in target:
            if approval.status == "skipped":
                continue
            approval.status = "upcoming"
            approval.decision = None
            approval.comment = None
            approval.acted_at = None
            if first_pending is None:
                first_pending = approval
        else:
            if approval.status not in {"approved", "skipped"}:
                approval.status = "upcoming"
    if first_pending:
        first_pending.status = "pending"
        return first_pending.step_key
    return None


def _advance_within_phase(record: InternalChangeRequest) -> bool:
    allowed_steps = _allowed_steps_for_record(record)
    if not allowed_steps:
        return False
    approvals = sorted(record.approvals, key=lambda item: item.order_index)
    for approval in approvals:
        if approval.step_key not in allowed_steps:
            continue
        if approval.status in {"pending", "hold"}:
            record.current_step = approval.step_key
            record.phase_step = approval.step_key
            return False
        if approval.status in {"upcoming", None}:
            if approval.step_key in {"related_manager_review", "chief_review", "request_manager_review"}:
                for sibling in approvals:
                    if sibling.step_key == approval.step_key and sibling.status in {"upcoming", None}:
                        sibling.status = "pending"
            else:
                approval.status = "pending"
            record.current_step = approval.step_key
            record.phase_step = approval.step_key
            return False
        if approval.status == "rejected":
            record.current_step = "rejected"
            record.status = "rejected"
            _set_phase_state(record, phase_status="rejected", phase_step="rejected")
            return False
    return True


def _realign_current_phase_after_update(record: InternalChangeRequest) -> None:
    phase = (record.phase or "").strip().lower()
    if phase in {"", "cancelled", "completed"} or not record.approvals:
        return

    current_step_key = (record.current_step or record.phase_step or "").strip().lower()
    if phase == "review" and current_step_key == "requester_review_routing":
        return

    allowed_steps = _allowed_steps_for_record(record)
    if not allowed_steps:
        return

    current_step_approvals = [
        approval for approval in record.approvals
        if approval.step_key == current_step_key
    ]
    has_active_current_step = any(
        approval.status in {"pending", "hold"}
        for approval in current_step_approvals
    )
    should_realign = current_step_key not in allowed_steps or not has_active_current_step
    if not should_realign:
        return

    phase_complete = _advance_within_phase(record)
    if phase_complete:
        if phase == "request":
            _set_phase_state(record, phase="request", phase_status="approved", phase_step="request_complete")
            record.current_step = "request_complete"
            record.status = "submitted"
        elif phase == "review":
            _set_phase_state(record, phase="review", phase_status="approved", phase_step="review_complete")
            record.current_step = "review_complete"
            record.status = "in_review"
        elif phase == "closure":
            _set_phase_state(record, phase="completed", phase_status="approved", phase_step="completed")
            record.current_step = "completed"
            record.status = "completed"
        return

    active_step_key = (record.current_step or record.phase_step or "").strip().lower()
    active_step_approvals = [
        approval for approval in record.approvals
        if approval.step_key == active_step_key
    ]
    phase_status = "pending" if any(approval.status == "hold" for approval in active_step_approvals) else "in_progress"
    _set_phase_state(record, phase=phase, phase_status=phase_status, phase_step=record.current_step or record.phase_step)


def _set_phase_state(
    record: InternalChangeRequest,
    *,
    phase: str | None = None,
    phase_status: str | None = None,
    phase_step: str | None = None,
) -> None:
    if phase is not None:
        record.phase = _normalize_phase(phase, default=record.phase or "request")
    if phase_status is not None:
        record.phase_status = _normalize_phase_status(phase_status, default=record.phase_status or "draft")
    if phase_step is not None:
        record.phase_step = phase_step


def _load_route_plan(record: InternalChangeRequest) -> dict[str, Any]:
    return internal_change_service.load_route_plan(record)


def _route_comment_assignee_emails(record: InternalChangeRequest) -> set[str]:
    """Emails selected on route for inline comment edits."""
    emails: set[str] = set()
    plan = _load_route_plan(record)
    if isinstance(plan, dict):
        for key in ("chief", "requestManager", "dgm", "dom", "jCoordinator"):
            contact = plan.get(key) or {}
            em = (contact.get("email") or "").strip().lower() if isinstance(contact, dict) else ""
            if em:
                emails.add(em)
        for key in ("chiefApprovers", "requestManagerApprovers"):
            contacts = plan.get(key) or []
            if not isinstance(contacts, list):
                continue
            for contact in contacts:
                if not isinstance(contact, dict):
                    continue
                em = (contact.get("email") or "").strip().lower()
                if em:
                    emails.add(em)
    meta = _load_json_field(record.customer_form_meta, {})
    if not isinstance(meta, dict):
        return emails
    for block_key in ("part1RequesterBlock", "part2RequesterBlock"):
        block = meta.get(block_key)
        if not isinstance(block, dict):
            continue
        for role in ("chief", "manager", "dgm", "jCoordinator"):
            r = block.get(role)
            if isinstance(r, dict):
                em = (r.get("email") or "").strip().lower()
                if em:
                    emails.add(em)
    return emails


def _is_retryable_db_error(error: OperationalError) -> bool:
    code = getattr(getattr(error, "orig", None), "pgcode", None)
    if code in {"40001", "40P01"}:
        return True
    message = str(error).lower()
    return any(token in message for token in ("database is locked", "deadlock", "serialization failure"))


def _build_change_request(payload: dict[str, Any], doc_no: str) -> InternalChangeRequest:
    return InternalChangeRequest(
        doc_no=doc_no,
        revision=payload.get("revision") or 0,
        parent_request_id=payload.get("parentRequestId"),
        requester_id=payload.get("requesterId"),
        requester_name=payload.get("requesterName"),
        requester_email=payload.get("requesterEmail"),
        requester_department=payload.get("requesterDepartment"),
        issue_date=payload.get("issueDate"),
        model_name=payload.get("modelName"),
        customer_name=payload.get("customerName"),
        part_no=payload.get("partNo"),
        control_items=_dump_json(payload.get("controlItems") or []),
        implemented_processes=_dump_json(payload.get("implementedProcesses") or []),
        detail_of_change=payload.get("detailOfChange"),
        reason_of_change=payload.get("reasonOfChange"),
        apply_to_other_sites=payload.get("applyToOtherSites"),
        jnhk_approval=payload.get("jnhkApproval"),
        jnhk_conditions=_dump_json(payload.get("jnhkConditions") or []),
        ask_for_approved_before_change=_coerce_bool(payload.get("askForApprovedBeforeChange")),
        plan_effective_date=payload.get("planEffectiveDate"),
        implemented_date=payload.get("implementedDate"),
        implement_before_approved=_coerce_bool(payload.get("implementBeforeApproved")),
        reason_implement_before_approved=payload.get("reasonImplementBeforeApproved"),
        urgency_type=payload.get("urgencyType"),
        specific_impact=payload.get("specificImpact"),
        change_classification=payload.get("changeClassification"),
        trial_before_change=payload.get("trialBeforeChange"),
        trial_plan_date=payload.get("trialPlanDate"),
        expected_permanent_date=payload.get("expectedPermanentDate"),
        requester_section_remark=payload.get("requesterSectionRemark"),
        requester_section_checked_by=payload.get("requesterSectionCheckedBy"),
        requester_section_checked_at=payload.get("requesterSectionCheckedAt"),
        status=payload.get("status") or "draft",
        current_step=payload.get("currentStep") or "draft",
        phase=_normalize_phase(payload.get("phase"), default="request"),
        phase_status=_normalize_phase_status(payload.get("phaseStatus"), default="draft"),
        phase_step=payload.get("phaseStep") or (payload.get("currentStep") or "draft"),
        pending_reason=payload.get("pendingReason"),
        cancel_reason=payload.get("cancelReason"),
        implement_submitted_at=_coerce_datetime(payload.get("implementSubmittedAt")),
        closure_submitted_at=_coerce_datetime(payload.get("closureSubmittedAt")),
        jnhk_submitted_at=_coerce_datetime(payload.get("jnhkSubmittedAt")),
        jnhk_result_date=payload.get("jnhkResultDate"),
        is_hidden=_coerce_bool(payload.get("isHidden")),
        monitor_required=_coerce_bool(payload.get("monitorRequired")),
        followup_status=payload.get("followupStatus"),
        site_name=payload.get("siteName"),
        impacted_units=_dump_json(payload.get("impactedUnits") or []),
        route_plan=_dump_json(payload.get("routePlan") or {}),
        control_rank=payload.get("controlRank"),
        exec_review_required=_coerce_bool(payload.get("execReviewRequired")),
        exec_review_status=payload.get("execReviewStatus"),
        fgm_comment=payload.get("fgmComment"),
        fgm_signed_at=_coerce_datetime(payload.get("fgmSignedAt")),
        vp_comment=payload.get("vpComment"),
        vp_signed_at=_coerce_datetime(payload.get("vpSignedAt")),
        jnhk_reference=payload.get("jnhkReference"),
        jnhk_sent_at=payload.get("jnhkSentAt"),
        jnhk_approved_at=payload.get("jnhkApprovedAt"),
        jnhk_result=payload.get("jnhkResult"),
        jnhk_comment=payload.get("jnhkComment"),
        customer_approval_required=_coerce_bool(payload.get("customerApprovalRequired")),
        customer_approval_status=payload.get("customerApprovalStatus"),
        customer_approval_date=payload.get("customerApprovalDate"),
        customer_approval_reference=payload.get("customerApprovalReference"),
        customer_approval_comment=payload.get("customerApprovalComment"),
        monitoring_plan_note=payload.get("monitoringPlanNote"),
        qa_closeout_status=payload.get("qaCloseoutStatus"),
        qa_closeout_comment=payload.get("qaCloseoutComment"),
        qa_closeout_completed_at=_coerce_datetime(payload.get("qaCloseoutCompletedAt")),
        qa_closeout_completed_by=payload.get("qaCloseoutCompletedBy"),
        quality_impact_result=payload.get("qualityImpactResult"),
        quality_impact_reason=payload.get("qualityImpactReason"),
        inform_customer_required=payload.get("informCustomerRequired"),
        inform_customer_remark=payload.get("informCustomerRemark"),
        monitoring_request_required=payload.get("monitoringRequestRequired"),
        monitoring_request_detail=payload.get("monitoringRequestDetail"),
        followup_audit_required=payload.get("followupAuditRequired"),
        followup_audit_detail=payload.get("followupAuditDetail"),
        part32_request_from_requester=payload.get("part32RequestFromRequester"),
        part32_inform_to_jnhk_date=_effective_part32_jnhk_inform_date(payload),
        part32_jnhk_inform_date=_effective_part32_jnhk_inform_date(payload),
        part32_gpcn_approved_result=payload.get("part32GpcnApprovedResult"),
        part32_jnhk_remark=payload.get("part32JnhkRemark"),
        closure_traceability_detail=payload.get("closureTraceabilityDetail"),
        closure_documents_updated_detail=payload.get("closureDocumentsUpdatedDetail"),
        closure_customer_approval_result=payload.get("closureCustomerApprovalResult"),
        closure_customer_approval_detail=payload.get("closureCustomerApprovalDetail"),
        closure_monitoring_result_required=payload.get("closureMonitoringResultRequired"),
        closure_monitoring_result_detail=payload.get("closureMonitoringResultDetail"),
        closure_followup_audit_required=payload.get("closureFollowupAuditRequired"),
        closure_followup_audit_detail=payload.get("closureFollowupAuditDetail"),
        customer_form_version=payload.get("customerFormVersion"),
        customer_form_meta=_dump_json(payload.get("customerFormMeta")) if payload.get("customerFormMeta") is not None else None,
        part1_concerned_sections=_dump_json(payload.get("part1ConcernedSections") or []),
        part1_review_rows=_dump_json(payload.get("part1ReviewRows") or []),
        part2_review_rows=_dump_json(payload.get("part2ReviewRows") or []),
        part3_signoff_matrix=_dump_json(payload.get("part3SignoffMatrix")) if payload.get("part3SignoffMatrix") is not None else None,
        part4_closure_signoff=_dump_json(payload.get("part4ClosureSignoff")) if payload.get("part4ClosureSignoff") is not None else None,
        theme=payload.get("theme"),
        project_name=payload.get("projectName"),
        period_start=payload.get("periodStart"),
        period_end=payload.get("periodEnd"),
        man_hours=payload.get("manHours"),
        cost=payload.get("cost"),
        purpose=payload.get("purpose"),
        challenges=payload.get("challenges"),
        internal_evaluation=_dump_json(payload.get("internalEvaluation")) if payload.get("internalEvaluation") is not None else None,
        related_departments=payload.get("relatedDepartments"),
        special_notes=payload.get("specialNotes"),
    )


def _queue_notification(email: str | None, title: str, message: str) -> None:
    internal_change_service.queue_notification(email, title, message)


def _run_deferred_notifications(record_id: int, callbacks: list) -> None:
    """Run notification callbacks in a background thread so the HTTP
    response can return immediately.  Each callback receives a fresh
    record loaded inside a new app-context / DB session."""
    if not callbacks:
        return
    app = current_app._get_current_object()

    def _bg():
        with app.app_context():
            rec = db.session.get(InternalChangeRequest, record_id)
            if not rec:
                return
            try:
                for fn in callbacks:
                    fn(rec)
                db.session.commit()
            except Exception as exc:
                db.session.rollback()
                app.logger.warning("Deferred notification error for record %s: %s", record_id, exc)

    threading.Thread(target=_bg, daemon=True).start()


def _get_frontend_url() -> str:
    return (
        current_app.config.get("FRONTEND_URL")
        or current_app.config.get("FRONTEND_BASE_URL")
        or os.getenv("FRONTEND_URL")
        or os.getenv("FRONTEND_BASE_URL")
        or default_frontend_base_url()
    ).rstrip("/")


def _first_text(*values: Any) -> str:
    for value in values:
        text = str(value or "").strip()
        if text:
            return text
    return ""


def _join_text_blocks(*values: Any, max_items: int = 2) -> str:
    parts: list[str] = []
    for value in values:
        text = str(value or "").strip()
        if not text or text in parts:
            continue
        parts.append(text)
        if len(parts) >= max_items:
            break
    return "\n\n".join(parts)


def _normalize_email_multiline_text(value: Any) -> str:
    text = str(value or "").strip()
    if not text:
        return ""
    text = html.unescape(text)
    text = re.sub(r"<br\s*/?>", "\n", text, flags=re.IGNORECASE)
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def _render_email_multiline_html(value: Any) -> Markup:
    text = _normalize_email_multiline_text(value)
    if not text:
        return Markup("-")
    return Markup("<br />").join(escape(part) for part in text.split("\n"))


def _phase_email_label(phase: str | None) -> str:
    normalized = (phase or "").strip().lower()
    return {
        "request": "Part 1 - Initial change request",
        "implement": "Part 2 - Implement request change",
        "review": "Part 3 - Review result and final approval",
        "closure": "Part 4 - Result form and internal approval",
        "completed": "Completed",
        "cancelled": "Cancelled",
    }.get(normalized, "Internal Change Request")


def _format_display_date(value: Any, fallback: str = "-") -> str:
    if isinstance(value, datetime):
        return value.strftime("%d/%m/%Y")
    text = str(value or "").strip()
    if not text:
        return fallback
    try:
        return datetime.fromisoformat(text.replace("Z", "+00:00")).strftime("%d/%m/%Y")
    except ValueError:
        return text


def _step_email_label(step_key: str | None) -> str:
    normalized = (step_key or "").strip()
    if not normalized:
        return "-"
    return APPROVAL_STEP_LABELS.get(normalized, normalized.replace("_", " ").title())


def _build_logo_image_asset() -> dict[str, str]:
    filename = "nhk_logo.png"
    path = os.path.abspath(os.path.join(current_app.root_path, "..", "frontend", "public", filename))
    cid = "nhk-logo"
    return {
        "cid": cid,
        "filename": filename,
        "path": path,
        "src": f"cid:{cid}",
        "fallback_url": f"{_get_frontend_url()}/{filename}",
    }


def _resolve_process_notice_part(record: InternalChangeRequest) -> str:
    phase = _normalize_phase(record.phase, default="request")
    step = (record.current_step or record.phase_step or "").strip().lower()
    if phase == "request":
        return "part1"
    if phase == "implement":
        return "part2"
    if phase == "review":
        return "part32" if step in REVIEW_FINAL_STEP_KEYS else "part31"
    if phase in {"closure", "completed"}:
        return "part4"
    if phase == "cancelled":
        if record.closure_submitted_at or step in {"closure_submitted", "completed"}:
            return "part4"
        if step in REVIEW_FINAL_STEP_KEYS or record.jnhk_submitted_at or record.jnhk_result:
            return "part32"
        if step == "requester_review_routing" or step in PHASE_APPROVAL_STEPS["review"]:
            return "part31"
        if record.implement_submitted_at:
            return "part2"
    return "part1"


def _build_process_notice_status(record: InternalChangeRequest, event: str, extra: dict[str, Any] | None) -> str:
    extra = extra or {}
    acted_step_label = _first_text(extra.get("step"), _step_email_label(extra.get("stepKey")))
    current_step_label = _step_email_label(record.current_step or record.phase_step)
    phase_status_label = {
        "draft": "Draft",
        "in_progress": "In progress",
        "pending": "Pending",
        "approved": "Approved",
        "rejected": "Rejected",
        "cancelled": "Cancelled",
    }.get(_normalize_phase_status(record.phase_status, default="in_progress"), "In progress")

    if event == "submitted":
        return f"Request Pending / {current_step_label}"
    if event == "implement_submitted":
        return f"Trial Pending / {current_step_label}"
    if event == "closure_submitted":
        return f"Result Pending / {current_step_label}"
    if event == "approval_approve":
        label = acted_step_label or current_step_label
        phase = _normalize_phase(record.phase, default="request")
        if phase == "request":
            return "Approved1 / Completed" if (record.status or "").strip().lower() == "completed" else f"Approved1 / {label}"
        if phase == "implement":
            return "Approved2 / Completed" if (record.status or "").strip().lower() == "completed" else f"Approved2 / {label}"
        return "Approved / Completed" if (record.status or "").strip().lower() == "completed" else f"Approved / {label}"
    if event == "approval_acknowledge":
        label = current_step_label if current_step_label != "-" else acted_step_label
        return f"Acknowledged / {label}" if label else "Acknowledged"
    if event == "approval_reject":
        return f"Rejected / {acted_step_label or current_step_label}"
    if event == "approval_hold":
        return f"Hold / {acted_step_label or current_step_label}"
    if event == "pending_back":
        return "Pending back / Requester revision"
    if event == "customer_required":
        return "Waiting customer approval"
    if event == "jnhk_submitted":
        return "Submitted to JNHK"
    if event == "jnhk_result_updated":
        result = _first_text(extra.get("result"), record.jnhk_result, record.part32_gpcn_approved_result)
        return f"JNHK {result.title()}" if result else "JNHK result updated"
    if event == "completed":
        return "Completed"
    if event == "cancelled":
        return "Cancelled"
    return f"{phase_status_label} / {current_step_label}" if current_step_label != "-" else phase_status_label


def _resolve_process_notice_date(record: InternalChangeRequest, event: str, extra: dict[str, Any] | None) -> str:
    extra = extra or {}
    if event in {"submitted", "pending_back", "cancelled", "customer_required"}:
        return _format_display_date(datetime.utcnow())
    if event == "implement_submitted":
        return _format_display_date(record.implement_submitted_at or record.updated_at or datetime.utcnow())
    if event == "closure_submitted":
        return _format_display_date(record.closure_submitted_at or record.updated_at or datetime.utcnow())
    if event == "jnhk_submitted":
        return _format_display_date(record.jnhk_submitted_at or record.updated_at or datetime.utcnow())
    if event == "jnhk_result_updated":
        return _format_display_date(extra.get("resultDate") or record.jnhk_result_date or record.updated_at or datetime.utcnow())
    if event.startswith("approval_"):
        acted_step_key = _first_text(extra.get("stepKey"))
        if acted_step_key:
            acted_at = next(
                (
                    approval.acted_at
                    for approval in (record.approvals or [])
                    if approval.step_key == acted_step_key and approval.acted_at
                ),
                None,
            )
            if acted_at:
                return _format_display_date(acted_at)
    return _format_display_date(record.updated_at or datetime.utcnow())


def _build_pending_step_email_context(record: InternalChangeRequest, pending: InternalChangeApproval) -> dict[str, str]:
    customer_meta = _load_json_field(record.customer_form_meta, {})
    part3_review = customer_meta.get("part3Review") if isinstance(customer_meta, dict) else {}
    if not isinstance(part3_review, dict):
        part3_review = {}
    route_plan = _load_route_plan(record)

    phase = _normalize_phase(record.phase, default="request")
    if phase == "implement":
        remark = _join_text_blocks(
            customer_meta.get("part2RemarkDetail"),
            customer_meta.get("part2Remark"),
            record.reason_of_change,
            record.detail_of_change,
        )
    elif phase == "review":
        remark = _join_text_blocks(
            part3_review.get("qualityImpactRemark"),
            record.monitoring_request_detail,
            record.followup_audit_detail,
            record.customer_approval_comment,
            record.jnhk_comment,
            record.reason_of_change,
        )
    elif phase == "closure":
        remark = _join_text_blocks(
            record.closure_traceability_detail,
            record.closure_documents_updated_detail,
            record.closure_customer_approval_detail,
            record.closure_monitoring_result_detail,
            record.closure_followup_audit_detail,
        )
    else:
        remark = _join_text_blocks(
            record.detail_of_change,
            record.reason_of_change,
            customer_meta.get("urgencyRemark"),
            record.requester_section_remark,
        )

    approval_link = f"{_get_frontend_url()}/forms/internal-change/{record.id}"
    pcn_no = _first_text(customer_meta.get("pcnNo"), record.doc_no, f"Request #{record.id}") or "-"
    request_name = _first_text(record.requester_name, record.requester_email, "-") or "-"
    request_date = _first_text(record.issue_date, "-") or "-"
    section = _first_text(route_plan.get("requesterSection"), record.requester_department, "-") or "-"
    description_keywords = _first_text(customer_meta.get("part1DescriptionKeywords"), record.detail_of_change, "-") or "-"
    model = _first_text(record.model_name, record.part_no, "-") or "-"
    approval_part = f"{_phase_email_label(phase)} / {pending.step_label or pending.step_key}"
    logo_image = _build_logo_image_asset()
    logo_src = logo_image["src"] if os.path.isfile(logo_image["path"]) else logo_image["fallback_url"]

    return {
        "approval_link": approval_link,
        "logo_src": logo_src,
        "logo_cid": logo_image["cid"],
        "logo_path": logo_image["path"],
        "logo_filename": logo_image["filename"],
        "pcn_no": pcn_no,
        "requester_name": request_name,
        "request_date": request_date,
        "section": section,
        "description_keywords": description_keywords,
        "model": model,
        "approval_part": approval_part,
        "remark": _normalize_email_multiline_text(remark) or "-",
        "remark_html": _render_email_multiline_html(remark),
    }


def _send_pending_step_email(
    email: str,
    record: InternalChangeRequest,
    pending: InternalChangeApproval,
) -> None:
    context = _build_pending_step_email_context(record, pending)
    subject = f"[ICR] Pending approval - {pending.step_label}"
    body = (
        f"{context['requester_name']} submitted an Internal Change Request for your approval.\n\n"
        f"PCN No.: {context['pcn_no']}\n"
        f"Request Date: {context['request_date']}\n"
        f"Request Name: {context['requester_name']}\n"
        f"Section: {context['section']}\n"
        f"Description key words proposal: {context['description_keywords']}\n"
        f"Model: {context['model']}\n"
        f"Approval part: {context['approval_part']}\n"
        f"Remark: {context['remark']}\n\n"
        f"View Detail: {context['approval_link']}"
    )

    html_body = None
    attachments = None
    try:
        html_body = render_template("email/internal_change_approval.html", **context)
    except Exception as error:
        current_app.logger.warning("Render internal change approval email failed: %s", error)

    if os.path.isfile(context["logo_path"]):
        attachments = [
            {
                "path": context["logo_path"],
                "name": context["logo_filename"],
                "mimetype": "image/png",
                "disposition": "inline",
                "headers": {
                    "Content-ID": f"<{context['logo_cid']}>",
                    "X-Attachment-Id": context["logo_cid"],
                },
            }
        ]

    try:
        schedule_email_notification(
            to_email=email,
            subject=subject,
            body=body,
            html_body=html_body,
            attachments=attachments,
        )
    except Exception as error:
        current_app.logger.warning("Failed to send internal change approval email to %s: %s", email, error)


def _collect_process_notice_recipients(record: InternalChangeRequest) -> list[str]:
    recipients: set[str] = set()
    checked_roles: set[str] = set()

    def add_email(email: str | None) -> None:
        normalized = (email or "").strip().lower()
        if normalized:
            recipients.add(normalized)

    add_email(record.requester_email)
    contacts = _collect_route_contacts(record)
    for email_group in contacts.values():
        for email in email_group:
            add_email(email)

    for approval in record.approvals or []:
        add_email(approval.assignee_email)
        role = (approval.assignee_role or "").strip().lower()
        if role and role not in checked_roles:
            checked_roles.add(role)
            users = User.query.filter(func.lower(User.role) == role).all()
            for user in users:
                add_email(user.email)

    return sorted(recipients)


def _build_process_notice_progress_image_url(part_key: str) -> str:
    safe_part = next((part["key"] for part in PROCESS_NOTICE_PARTS if part["key"] == part_key), "part1")
    return f"{_get_frontend_url()}/email-progress/internal-change-progress-{safe_part}.png"


def _build_process_notice_progress_image_asset(part_key: str) -> dict[str, str]:
    safe_part = next((part["key"] for part in PROCESS_NOTICE_PARTS if part["key"] == part_key), "part1")
    filename = f"internal-change-progress-{safe_part}.png"
    path = os.path.abspath(
        os.path.join(current_app.root_path, "..", "frontend", "public", "email-progress", filename)
    )
    cid = f"internal-change-progress-{safe_part}"
    return {
        "cid": cid,
        "filename": filename,
        "path": path,
        "src": f"cid:{cid}",
        "fallback_url": _build_process_notice_progress_image_url(safe_part),
    }


def _build_process_notice_email_context(
    record: InternalChangeRequest,
    event: str,
    extra: dict[str, Any] | None = None,
) -> dict[str, Any]:
    customer_meta = _load_json_field(record.customer_form_meta, {})
    route_plan = _load_route_plan(record)

    current_part_key = _resolve_process_notice_part(record)
    part_index_map = {part["key"]: index for index, part in enumerate(PROCESS_NOTICE_PARTS)}
    current_index = part_index_map.get(current_part_key, 0)
    parts: list[dict[str, str]] = []
    for index, part in enumerate(PROCESS_NOTICE_PARTS):
        if index < current_index:
            bg_color = "#7dd39d"
            text_color = "#0a2f1c"
            border_color = "#0c4f31"
        elif part["key"] == current_part_key:
            bg_color = "#08b952"
            text_color = "#ffffff"
            border_color = "#053b24"
        else:
            bg_color = "#d9d9d9"
            text_color = "#121212"
            border_color = "#17384b"
        parts.append(
            {
                "key": part["key"],
                "short": part["short"],
                "label": part["label"],
                "label_html": part.get("label_html") or part["label"],
                "width": part.get("width") or "20%",
                "bg_color": bg_color,
                "text_color": text_color,
                "border_color": border_color,
            }
        )

    approval_link = f"{_get_frontend_url()}/forms/internal-change/{record.id}"
    pcn_no = _first_text(customer_meta.get("pcnNo"), record.doc_no, f"Request #{record.id}") or "-"
    request_name = _first_text(record.requester_name, record.requester_email, "-") or "-"
    request_date = _format_display_date(record.issue_date)
    section = _first_text(route_plan.get("requesterSection"), record.requester_department, "-") or "-"
    description_keywords = _first_text(customer_meta.get("part1DescriptionKeywords"), record.detail_of_change, "-") or "-"
    model = _first_text(record.model_name, record.part_no, "-") or "-"
    status_approval = _build_process_notice_status(record, event, extra)
    approval_part = next((part for part in PROCESS_NOTICE_PARTS if part["key"] == current_part_key), PROCESS_NOTICE_PARTS[0])
    progress_image = _build_process_notice_progress_image_asset(current_part_key)
    progress_image_src = progress_image["src"] if os.path.isfile(progress_image["path"]) else progress_image["fallback_url"]

    return {
        "approval_link": approval_link,
        "pcn_no": pcn_no,
        "request_date": request_date,
        "requester_name": request_name,
        "section": section,
        "description_keywords": description_keywords,
        "model": model,
        "status_approval": status_approval,
        "approval_part": approval_part["label"],
        "approval_part_short": approval_part["short"],
        "status_date": _resolve_process_notice_date(record, event, extra),
        "progress_image_src": progress_image_src,
        "progress_image_cid": progress_image["cid"],
        "progress_image_path": progress_image["path"],
        "progress_image_filename": progress_image["filename"],
        "parts": parts,
    }


def _send_process_notice_email(
    record: InternalChangeRequest,
    event: str,
    extra: dict[str, Any] | None = None,
) -> None:
    recipients = _collect_process_notice_recipients(record)
    if not recipients:
        return

    context = _build_process_notice_email_context(record, event, extra)
    subject = f"[ICR] Process notice update - {context['pcn_no']} - {context['status_approval']}"
    body = (
        "Process Change Notice update\n\n"
        f"PCN No.: {context['pcn_no']}\n"
        f"Request Date: {context['request_date']}\n"
        f"Request Name: {context['requester_name']}\n"
        f"Section: {context['section']}\n"
        f"Description key words proposal: {context['description_keywords']}\n"
        f"Model: {context['model']}\n"
        f"Status Approval: {context['status_approval']}\n"
        f"Part: {context['approval_part_short']}\n"
        f"Date: {context['status_date']}\n\n"
        f"View: {context['approval_link']}"
    )

    html_body = None
    attachments = None
    try:
        html_body = render_template("email/internal_change_process_notice.html", **context)
    except Exception as error:
        current_app.logger.warning("Render internal change process notice email failed: %s", error)

    if os.path.isfile(context["progress_image_path"]):
        attachments = [
            {
                "path": context["progress_image_path"],
                "name": context["progress_image_filename"],
                "mimetype": "image/png",
                "disposition": "inline",
                "headers": {
                    "Content-ID": f"<{context['progress_image_cid']}>",
                    "X-Attachment-Id": context["progress_image_cid"],
                },
            }
        ]

    for email in recipients:
        try:
            schedule_email_notification(
                to_email=email,
                subject=subject,
                body=body,
                html_body=html_body,
                attachments=attachments,
            )
        except Exception as error:
            current_app.logger.warning("Failed to send internal change process notice email to %s: %s", email, error)


def _collect_route_contacts(record: InternalChangeRequest) -> dict[str, set[str]]:
    contacts = {
        "chief": set(),
        "request_manager": set(),
        "dgm": set(),
        # legacy key used by older route plans / code paths
        "dom": set(),
        "j_coordinator": set(),
        "related": set(),
        "qa": set(),
        "customer": set(),
    }
    plan = _load_route_plan(record)
    if not plan:
        return contacts
    chief = plan.get("chief") or {}
    if chief.get("email"):
        contacts["chief"].add(chief["email"])
    request_mgr = plan.get("requestManager") or {}
    if request_mgr.get("email"):
        contacts["request_manager"].add(request_mgr["email"])
    dgm = plan.get("dgm") or plan.get("dom") or {}
    if isinstance(dgm, dict) and dgm.get("email"):
        contacts["dgm"].add(dgm["email"])
        contacts["dom"].add(dgm["email"])
    j_coord = plan.get("jCoordinator") or {}
    if isinstance(j_coord, dict) and j_coord.get("email"):
        contacts["j_coordinator"].add(j_coord["email"])
    qa_coordinator = plan.get("qaCoordinator") or {}
    if qa_coordinator.get("email"):
        contacts["qa"].add(qa_coordinator["email"])

    # multi assignees for chief/request section manager
    chief_emails = _get_multi_assignee_emails_for_key(record, "chiefApprovers", legacy_key="chief")
    for email in chief_emails:
        contacts["chief"].add(email)

    mgr_emails = _get_multi_assignee_emails_for_key(record, "requestManagerApprovers", legacy_key="requestManager")
    for email in mgr_emails:
        contacts["request_manager"].add(email)
    contacts["related"].update(_resolve_related_manager_emails_from_plan(plan))
    customer = plan.get("customerContact") or {}
    if isinstance(customer, dict) and customer.get("email"):
        contacts["customer"].add(customer["email"])
    return contacts


def _normalize_department_key(value: str | None) -> str:
    return (value or "").strip().lower().replace(" ", "").replace("#", "").replace("_", "").replace("-", "")


def _is_related_section_manager_user(user: User) -> bool:
    role = _normalize_role(getattr(user, "role", None))
    if role == "related_manager":
        return True

    position = str(getattr(user, "position", None) or "").strip().lower()
    return "manager" in position and "general manager" not in position


def _resolve_related_manager_emails_from_plan(plan: dict[str, Any] | None) -> set[str]:
    if not plan or not isinstance(plan, dict):
        return set()

    related = plan.get("relatedManagers") or []
    dept_keys: set[str] = set()
    manual_emails: set[str] = set()

    for mgr in related:
        if not isinstance(mgr, dict):
            continue
        email = (mgr.get("contactEmail") or mgr.get("email") or "").strip()
        if email:
            manual_emails.add(email)
        dept = mgr.get("department")
        if dept:
            dept_keys.add(str(dept))

    if not dept_keys:
        return manual_emails

    wanted = {_normalize_department_key(dept) for dept in dept_keys if _normalize_department_key(dept)}
    direct_matches: dict[str, set[str]] = {dept: set() for dept in wanted}
    manager_fallbacks: dict[str, set[str]] = {dept: set() for dept in wanted}

    for user in User.query.order_by(User.id.asc()).all():
        email = (getattr(user, "email", None) or "").strip()
        if not email:
            continue
        dept_key = _normalize_department_key(getattr(user, "department", None))
        if dept_key not in wanted:
            continue

        if _normalize_role(getattr(user, "role", None)) == "related_manager":
            direct_matches[dept_key].add(email)
            continue
        if _is_related_section_manager_user(user):
            manager_fallbacks[dept_key].add(email)

    resolved = set(manual_emails)
    for dept_key in wanted:
        resolved.update(direct_matches[dept_key] or manager_fallbacks[dept_key])
    return resolved


def _get_related_manager_emails_for_record(record: InternalChangeRequest) -> list[str]:
    """Return all emails of related managers based on selected relatedManagers departments."""
    plan = _load_route_plan(record)
    return sorted(_resolve_related_manager_emails_from_plan(plan), key=lambda x: (x or "").lower())


def _get_multi_assignee_emails_for_key(record: InternalChangeRequest, key: str, legacy_key: str | None = None) -> list[str]:
    """Return all assignee emails from routePlan[key] (list) or routePlan[legacy_key] (single)."""
    phase = (record.phase or "").strip().lower()
    part4_signoff = _load_json_field(record.part4_closure_signoff, {})
    if (phase == "closure" or record.closure_submitted_at is not None) and isinstance(part4_signoff, dict):
        closure_list_key = {
            "chiefApprovers": "chiefApprovers",
            "requestManagerApprovers": "managerApprovers",
        }.get(key)
        closure_single_key = {
            "chiefApprovers": "chief",
            "requestManagerApprovers": "manager",
        }.get(key)
        wanted: set[str] = set()
        if closure_list_key:
            list_val = part4_signoff.get(closure_list_key)
            if isinstance(list_val, list):
                for item in list_val:
                    if not isinstance(item, dict):
                        continue
                    email = item.get("email")
                    if email and str(email).strip():
                        wanted.add(str(email).strip())
        if closure_single_key:
            legacy = part4_signoff.get(closure_single_key) or {}
            if isinstance(legacy, dict):
                email = legacy.get("email")
                if email and str(email).strip():
                    wanted.add(str(email).strip())
        if wanted:
            return sorted(wanted, key=lambda x: (x or "").lower())

    plan = _load_route_plan(record)
    if not plan or not isinstance(plan, dict):
        return []

    wanted: set[str] = set()

    list_val = plan.get(key)
    if isinstance(list_val, list):
        for item in list_val:
            if not isinstance(item, dict):
                continue
            email = item.get("email")
            if email and str(email).strip():
                wanted.add(str(email).strip())

    if legacy_key:
        legacy = plan.get(legacy_key) or {}
        if isinstance(legacy, dict):
            email = legacy.get("email")
            if email and str(email).strip():
                wanted.add(str(email).strip())

    return sorted(wanted, key=lambda x: (x or "").lower())


def _notify_state_change(record: InternalChangeRequest, event: str, extra: dict[str, Any] | None = None) -> None:
    contacts = _collect_route_contacts(record)
    requester_email = (record.requester_email or "").strip() or None
    doc_label = record.doc_no or f"Request #{record.id}"
    current_step = record.current_step or "-"
    message_context = {
        "doc": doc_label,
        "status": record.status,
        "step": current_step,
    }
    if extra:
        message_context.update(extra)

    def fmt(template: str) -> str:
        return template.format(**message_context)

    if event == "submitted":
        if requester_email:
            _queue_notification(
                requester_email,
                f"[ICR] ส่งคำขอเรียบร้อย ({doc_label})",
                fmt("ระบบได้รับคำขอแล้ว ปัจจุบันอยู่ที่ขั้น {step}"),
            )
        submit_contacts = contacts["chief"] | contacts["request_manager"] | contacts["dgm"] | contacts["j_coordinator"]
        for email in submit_contacts:
            _queue_notification(
                email,
                f"[ICR] คำขอใหม่รอการอนุมัติ ({doc_label})",
                fmt("มี Internal Change ใหม่ กรุณาตรวจสอบที่ขั้น {step}."),
            )

    elif event == "approval_approve":
        if requester_email:
            _queue_notification(
                requester_email,
                f"[ICR] ขั้นตอนอนุมัติผ่าน ({doc_label})",
                fmt("คำขอเดินหน้าต่อไปยัง {step}."),
            )

    elif event == "approval_acknowledge":
        acted_step_label = _first_text((extra or {}).get("step"), _step_email_label((extra or {}).get("stepKey")))
        current_step_label = _step_email_label(record.current_step or record.phase_step)
        if requester_email:
            _queue_notification(
                requester_email,
                f"[ICR] Acknowledge แล้ว ({doc_label})",
                f"มีการ Acknowledge จาก {acted_step_label or '-'} ปัจจุบันคำขออยู่ที่ขั้น {current_step_label}.",
            )

    elif event == "approval_reject":
        if requester_email:
            _queue_notification(
                requester_email,
                f"[ICR] จำเป็นต้องแก้ไข ({doc_label})",
                fmt("มีการ Reject จาก {step}. กรุณาตรวจสอบในระบบ."),
            )

    elif event == "customer_required":
        for email in contacts["customer"]:
            _queue_notification(
                email,
                f"[ICR] โปรดขออนุมัติลูกค้า ({doc_label})",
                fmt("คำขอนี้ต้องการการอนุมัติจากลูกค้า."),
            )

    elif event == "approval_hold":
        if requester_email:
            _queue_notification(
                requester_email,
                f"[ICR] ขอข้อมูลเพิ่ม ({doc_label})",
                fmt("ผู้อนุมัติที่ขั้น {step} ขอข้อมูลเพิ่มเติม กรุณาตรวจสอบในระบบและเพิ่มข้อมูลแล้วแจ้งกลับ."),
            )
        hold_contacts = contacts["chief"] | contacts["request_manager"] | contacts["dgm"] | contacts["j_coordinator"]
        for email in hold_contacts:
            _queue_notification(
                email,
                f"[ICR] Hold – ขอข้อมูลเพิ่ม ({doc_label})",
                fmt("คำขอนี้ถูก Hold ที่ขั้น {step} รอ Requester เพิ่มข้อมูล."),
            )
        if (extra or {}).get("notifyCqeStaff"):
            cqe_assignees = {
                (approval.assignee_email or "").strip()
                for approval in (record.approvals or [])
                if approval.step_key == "cqe_review" and (approval.assignee_email or "").strip()
            }
            for email in cqe_assignees:
                _queue_notification(
                    email,
                    f"[ICR] Hold – โปรดทบทวนผลการรีวิว ({doc_label})",
                    fmt("คำขอนี้ถูก Hold ที่ขั้น {step} กรุณาทบทวนร่วมกับ Requester และอัปเดตข้อมูลก่อนส่งใหม่."),
                )

    elif event == "review_routing_requested":
        if requester_email:
            _queue_notification(
                requester_email,
                f"[ICR] โปรดกรอก Part 3 routing ({doc_label})",
                "VP approved แล้ว กรุณาเปิด Part 3 review routing / notification และเลือก Need JNHK approval ก่อนส่งต่อ.",
            )

    elif event == "review_routing_submitted":
        if requester_email and (record.jnhk_approval or "").strip().lower() == "no_need":
            _queue_notification(
                requester_email,
                f"[ICR] Part 3 routing submitted ({doc_label})",
                "Requester review routing เสร็จแล้ว ระบบข้าม Part 3.2 และพร้อมไปต่อที่ Part 4.",
            )

    elif event == "completed":
        related_staffs = set()
        for group in contacts.values():
            related_staffs.update(group)
        related_staffs.update(
            (approval.assignee_email or "").strip()
            for approval in (record.approvals or [])
            if (approval.assignee_email or "").strip()
        )
        if requester_email:
            related_staffs.add(requester_email)
        for email in sorted(email for email in related_staffs if email):
            _queue_notification(
                email,
                f"[ICR] Part 4 completed ({doc_label})",
                fmt("ระบบปิดงาน Part 4 เรียบร้อยแล้ว ปัจจุบันคำขออยู่ที่ขั้น {step}."),
            )

    # แจ้งเตือน QA เมื่อเปิด monitoring
    if record.monitor_required and event in {"submitted", "approval_approve"}:
        qa_contacts = contacts["qa"]
        for email in qa_contacts:
            _queue_notification(
                email,
                f"[ICR] Monitoring ถูกเปิด ({doc_label})",
                "ระบบได้สร้างงานติดตามผล กรุณาเข้าหน้า Follow-up Board.",
            )

    _send_process_notice_email(record, event, extra)


def _should_skip_step(record: InternalChangeRequest, step: dict[str, Any]) -> bool:
    step_key = step.get("step_key")
    if not step_key:
        return False
    if step_key == "customer_approval":
        return True
    control_rank = (record.control_rank or "").lower()
    if step.get("requires_control_rank"):
        required = {value.lower() for value in step["requires_control_rank"]}
        if control_rank not in required:
            return True
    req_field = step.get("requires_field")
    if req_field and isinstance(req_field, dict):
        field_name = req_field.get("field")
        expected = req_field.get("value")
        actual = getattr(record, field_name, None)
        if actual != expected:
            return True
    if step_key == "related_manager_review":
        plan = _load_route_plan(record)
        related = plan.get("relatedManagers") if isinstance(plan, dict) else None
        if not related:
            return True
    return False


def _get_requester_role(record: InternalChangeRequest) -> str | None:
    """Return requester's highest workflow role for skip logic."""
    user = None
    if record.requester_id:
        user = User.query.get(record.requester_id)
    if not user and (record.requester_email or "").strip():
        user = User.query.filter(func.lower(User.email) == record.requester_email.strip().lower()).first()
    if user:
        derived_roles = [
            role
            for role in _derived_internal_change_roles_for_user(user)
            if role in ROLE_MIN_ORDER
        ]
        if derived_roles:
            return min(derived_roles, key=lambda role: ROLE_MIN_ORDER[role])
        if user.role:
            return (user.role or "").strip().lower()
    return None


def _should_skip_step_for_requester_level(
    record: InternalChangeRequest, step: dict[str, Any], order_index: int, requester_role: str | None
) -> bool:
    """Skip steps at or below requester's position so request does not go 'down' to lower approvers."""
    if not requester_role:
        return False
    requester_level = ROLE_MIN_ORDER.get(requester_role)
    if requester_level is None:
        return False
    return order_index <= requester_level


def _sync_approval_flow(record: InternalChangeRequest) -> None:
    requester_role = _get_requester_role(record)
    approvals_by_key = {
        approval.step_key: approval
        for approval in record.approvals
        if approval.step_key not in {"related_manager_review", "chief_review", "request_manager_review"}
    }
    related_desired_emails = set(
        (email or "").strip().lower() for email in _get_related_manager_emails_for_record(record) if (email or "").strip()
    )
    related_by_email: dict[str, Any] = {
        (approval.assignee_email or "").strip().lower(): approval
        for approval in record.approvals
        if approval.step_key == "related_manager_review" and (approval.assignee_email or "").strip()
    }
    related_all_existing = [a for a in record.approvals if a.step_key == "related_manager_review"]
    for idx, step in enumerate(APPROVAL_FLOW):
        step_key = step["step_key"]

        # chief_review supports multi-assignees approvals
        if step_key == "chief_review":
            should_skip = _should_skip_step(record, step) or _should_skip_step_for_requester_level(
                record, step, idx, requester_role
            )
            desired = set(
                (e or "").strip().lower()
                for e in _get_multi_assignee_emails_for_key(record, "chiefApprovers", legacy_key="chief")
                if (e or "").strip()
            )
            existing_multi = [a for a in record.approvals if a.step_key == step_key]
            existing_by_email = {
                (a.assignee_email or "").strip().lower(): a
                for a in existing_multi
                if (a.assignee_email or "").strip()
            }
            for email in sorted(desired):
                approval = existing_by_email.get(email)
                if not approval:
                    approval = InternalChangeApproval(
                        change_request=record,
                        step_key=step_key,
                        step_label=step["label"],
                        assignee_role=step.get("role"),
                        assignee_email=email,
                        status="pending" if idx == 0 else "upcoming",
                        order_index=idx,
                    )
                    record.approvals.append(approval)
                    existing_by_email[email] = approval
                else:
                    approval.step_label = step["label"]
                    approval.assignee_role = step.get("role")
                    approval.order_index = idx

                if approval.status not in {"approved", "rejected", "hold"}:
                    if should_skip:
                        approval.status = "skipped"
                    elif approval.status == "skipped":
                        approval.status = "upcoming"

            # skip approvals not desired
            for approval in existing_multi:
                if approval.status in {"approved", "rejected", "hold"}:
                    continue
                email_key = (approval.assignee_email or "").strip().lower()
                if desired and email_key not in desired:
                    approval.status = "skipped"
                elif not desired:
                    approval.status = "skipped"
            continue

        # request_manager_review supports multi-assignees approvals
        if step_key == "request_manager_review":
            should_skip = _should_skip_step(record, step) or _should_skip_step_for_requester_level(
                record, step, idx, requester_role
            )
            desired = set(
                (e or "").strip().lower()
                for e in _get_multi_assignee_emails_for_key(
                    record, "requestManagerApprovers", legacy_key="requestManager"
                )
                if (e or "").strip()
            )
            existing_multi = [a for a in record.approvals if a.step_key == step_key]
            existing_by_email = {
                (a.assignee_email or "").strip().lower(): a
                for a in existing_multi
                if (a.assignee_email or "").strip()
            }
            for email in sorted(desired):
                approval = existing_by_email.get(email)
                if not approval:
                    approval = InternalChangeApproval(
                        change_request=record,
                        step_key=step_key,
                        step_label=step["label"],
                        assignee_role=step.get("role"),
                        assignee_email=email,
                        status="pending" if idx == 0 else "upcoming",
                        order_index=idx,
                    )
                    record.approvals.append(approval)
                    existing_by_email[email] = approval
                else:
                    approval.step_label = step["label"]
                    approval.assignee_role = step.get("role")
                    approval.order_index = idx

                if approval.status not in {"approved", "rejected", "hold"}:
                    if should_skip:
                        approval.status = "skipped"
                    elif approval.status == "skipped":
                        approval.status = "upcoming"

            # skip approvals not desired
            for approval in existing_multi:
                if approval.status in {"approved", "rejected", "hold"}:
                    continue
                email_key = (approval.assignee_email or "").strip().lower()
                if desired and email_key not in desired:
                    approval.status = "skipped"
                elif not desired:
                    approval.status = "skipped"
            continue

        # related_manager_review supports multi-assignee approvals (all related managers in selected departments)
        if step_key == "related_manager_review":
            should_skip = _should_skip_step(record, step) or _should_skip_step_for_requester_level(
                record, step, idx, requester_role
            )

            # 1) Ensure approvals exist for each desired email
            if related_desired_emails:
                for email in sorted(related_desired_emails):
                    approval = related_by_email.get(email)
                    if not approval:
                        approval = InternalChangeApproval(
                            change_request=record,
                            step_key=step_key,
                            step_label=step["label"],
                            assignee_role=step.get("role"),
                            assignee_email=email,
                            status="pending" if idx == 0 else "upcoming",
                            order_index=idx,
                        )
                        record.approvals.append(approval)
                        related_by_email[email] = approval
                        related_all_existing.append(approval)
                    else:
                        approval.step_label = step["label"]
                        approval.assignee_role = step.get("role")
                        approval.order_index = idx

                    if approval.status not in {"approved", "rejected", "hold"}:
                        if should_skip:
                            approval.status = "skipped"
                        elif approval.status == "skipped":
                            approval.status = "upcoming"

            # 2) Skip any existing related-manager approvals that are not desired
            for approval in related_all_existing:
                if approval.status in {"approved", "rejected", "hold"}:
                    continue
                if not (approval.assignee_email or "").strip():
                    approval.status = "skipped"
                    continue
                email_key = (approval.assignee_email or "").strip().lower()
                if related_desired_emails and email_key not in related_desired_emails:
                    approval.status = "skipped"
                elif not related_desired_emails:
                    approval.status = "skipped"
            continue

        approval = approvals_by_key.get(step_key)
        if not approval:
            approval = InternalChangeApproval(
                change_request=record,
                step_key=step_key,
                step_label=step["label"],
                assignee_role=step.get("role"),
                assignee_email=_get_assignee_email_for_step(record, step_key),
                status="pending" if idx == 0 else "upcoming",
                order_index=idx,
            )
            record.approvals.append(approval)
            approvals_by_key[step_key] = approval
        else:
            approval.step_label = step["label"]
            approval.assignee_role = step.get("role")
            approval.assignee_email = _get_assignee_email_for_step(record, step_key)
            approval.order_index = idx

        if approval.status not in {"approved", "rejected", "hold"}:
            if _should_skip_step(record, step):
                approval.status = "skipped"
            elif _should_skip_step_for_requester_level(record, step, idx, requester_role):
                approval.status = "skipped"
            elif approval.status == "skipped":
                approval.status = "upcoming"

    record.approvals.sort(key=lambda item: item.order_index)


def _get_assignee_email_for_step(record: InternalChangeRequest, step_key: str) -> str | None:
    """Get assignee email from route plan for steps that use it (dom, j_coordinator, etc.)."""
    plan = _load_route_plan(record)
    signoff_matrix = _load_json_field(record.part3_signoff_matrix, {})
    part4_signoff = _load_json_field(record.part4_closure_signoff, {})
    if not isinstance(signoff_matrix, dict):
        signoff_matrix = {}
    if not isinstance(part4_signoff, dict):
        part4_signoff = {}
    cqe_signoff = signoff_matrix.get("cqeDevStaff") if isinstance(signoff_matrix.get("cqeDevStaff"), dict) else {}
    fgm_signoff = signoff_matrix.get("fgm") if isinstance(signoff_matrix.get("fgm"), dict) else {}
    vp_signoff = signoff_matrix.get("vp") if isinstance(signoff_matrix.get("vp"), dict) else {}
    closure_signoff_map = {
        "chief_review": ("chief", "email"),
        "request_manager_review": ("manager", "email"),
        "dom_review": ("dgm", "email"),
        "j_coordinator_review": ("jCoordinator", "email"),
        "cqe_chief_review": ("cqeDev", "reviewedEmail"),
        "cqe_manager_review": ("cqeDev", "managerEmail"),
    }
    closure_unique_steps = {"chief_review", "request_manager_review", "dom_review", "j_coordinator_review"}
    closure_cqe_steps = {"cqe_review", "cqe_chief_review", "cqe_manager_review"}
    is_closure_context = (record.phase or "").strip().lower() == "closure" or record.closure_submitted_at is not None
    if step_key in closure_unique_steps or (step_key in closure_cqe_steps and is_closure_context):
        group_key, email_key = closure_signoff_map.get(step_key, (None, None))
        if group_key and email_key:
            group = part4_signoff.get(group_key)
            if isinstance(group, dict):
                closure_email = (group.get(email_key) or "").strip()
                if closure_email:
                    return closure_email or None
    if not plan or not isinstance(plan, dict):
        if step_key == "cqe_chief_review":
            return (cqe_signoff.get("reviewedEmail") or "").strip() or None
        if step_key == "cqe_manager_review":
            return (cqe_signoff.get("managerEmail") or "").strip() or None
        if step_key == "exec_fgm_review":
            return (fgm_signoff.get("email") or "").strip() or None
        if step_key == "exec_vp_review":
            return (vp_signoff.get("email") or "").strip() or None
        return None
    if step_key == "chief_review":
        chief = plan.get("chief") or {}
        return (chief.get("email") or "").strip() or None
    if step_key == "request_manager_review":
        manager = plan.get("requestManager") or {}
        return (manager.get("email") or "").strip() or None
    if step_key == "dom_review":
        dgm = plan.get("dgm") or plan.get("dom") or {}
        return (dgm.get("email") or "").strip() or None
    if step_key == "j_coordinator_review":
        jc = plan.get("jCoordinator") or {}
        return (jc.get("email") or "").strip() or None
    if step_key == "qa_registration":
        qa = plan.get("qaCoordinator") or {}
        return (qa.get("email") or "").strip() or None
    if step_key == "cqe_chief_review":
        return (cqe_signoff.get("reviewedEmail") or "").strip() or None
    if step_key == "cqe_manager_review":
        return (cqe_signoff.get("managerEmail") or "").strip() or None
    if step_key == "exec_fgm_review":
        return (fgm_signoff.get("email") or "").strip() or None
    if step_key == "exec_vp_review":
        return (vp_signoff.get("email") or "").strip() or None
    if step_key == "customer_approval":
        customer = plan.get("customerContact") or {}
        return (customer.get("email") or "").strip() or None
    return None


def _required_explicit_next_assignee(
    record: InternalChangeRequest, current_step_key: str
) -> tuple[str, str] | None:
    phase = (record.phase or "").strip().lower()
    if phase == "closure":
        required_by_step = {
            "cqe_review": ("cqe_chief_review", "QE/DEV Chief"),
            "cqe_chief_review": ("cqe_manager_review", "QE/DEV Manager"),
        }
    else:
        required_by_step = {
            "cqe_review": ("cqe_chief_review", "QE/DEV Chief"),
            "cqe_chief_review": ("cqe_manager_review", "QE/DEV Manager"),
            "cqe_manager_review": ("exec_fgm_review", "FGM"),
            "exec_fgm_review": ("exec_vp_review", "VP"),
        }
    target = required_by_step.get(current_step_key)
    if not target:
        return None

    next_step_key, next_label = target
    flow_entry = next(
        ((idx, step) for idx, step in enumerate(APPROVAL_FLOW) if step.get("step_key") == next_step_key),
        None,
    )
    if not flow_entry:
        return None

    order_index, step = flow_entry
    requester_role = _get_requester_role(record)
    if _should_skip_step(record, step) or _should_skip_step_for_requester_level(record, step, order_index, requester_role):
        return None

    assignee_email = _get_assignee_email_for_step(record, next_step_key)
    if assignee_email:
        return None
    return next_step_key, next_label


def _find_notification_recipients(role: str | None, email: str | None):
    recipients: list[User] = []
    recipient_emails: set[str] = set()

    def _append_recipient(user: User | None) -> None:
        if not user:
            return
        email_key = (getattr(user, "email", None) or "").strip().lower()
        if not email_key or email_key in recipient_emails:
            return
        recipients.append(user)
        recipient_emails.add(email_key)

    if email:
        user = User.query.filter(func.lower(User.email) == email.lower()).first()
        _append_recipient(user)
    if not recipients and role and not email:
        normalized_role = _normalize_role(role)
        for user in User.query.order_by(User.name.asc()).all():
            if _internal_change_role_matches(normalized_role, _derived_internal_change_roles_for_user(user)):
                _append_recipient(user)
    return recipients


def _validate_required_route_contacts(
    record: InternalChangeRequest,
    required_keys: list[str],
    prefer_part4_signoff: bool = False,
) -> list[str]:
    labels = {
        "chief": "Chief email",
        "requestManager": "Manager of request section email",
        "dgm": "DGM email",
        # legacy key
        "dom": "DGM email",
        "jCoordinator": "J Coordinator email",
        "qaCoordinator": "QA coordinator email",
    }
    plan = _load_route_plan(record)
    part4_signoff = _load_json_field(record.part4_closure_signoff, {}) if prefer_part4_signoff else {}
    if not isinstance(plan, dict):
        plan = {}
    if prefer_part4_signoff and not isinstance(part4_signoff, dict):
        part4_signoff = {}

    missing: list[str] = []
    part4_group_map = {
        "chief": "chief",
        "requestManager": "manager",
        "dgm": "dgm",
        "dom": "dgm",
        "jCoordinator": "jCoordinator",
    }
    for key in required_keys:
        signoff_email = ""
        if prefer_part4_signoff:
            if key == "chief":
                signoff_email = _first_text(*_get_multi_assignee_emails_for_key(record, "chiefApprovers", legacy_key="chief"))
            elif key == "requestManager":
                signoff_email = _first_text(*_get_multi_assignee_emails_for_key(record, "requestManagerApprovers", legacy_key="requestManager"))
            group = part4_signoff.get(part4_group_map.get(key, ""))
            if not signoff_email and isinstance(group, dict):
                signoff_email = (group.get("email") or "").strip()
        if signoff_email:
            continue
        if key == "dgm":
            contact = plan.get("dgm") or plan.get("dom") or {}
        else:
            contact = plan.get(key) or {}
        email = (contact.get("email") or "").strip() if isinstance(contact, dict) else ""
        if not email:
            missing.append(labels.get(key, key))
    return missing


def _has_text(value: Any) -> bool:
    return bool(str(value or "").strip())


def _load_json_field(value: Any, default):
    if value is None:
        return default
    if isinstance(value, (dict, list)):
        return value
    if isinstance(value, str):
        text = value.strip()
        if not text:
            return default
        try:
            parsed = json.loads(text)
            return parsed
        except Exception:
            return default
    return default


def _effective_part32_jnhk_inform_date(source: Any) -> str | None:
    if isinstance(source, dict):
        return _first_text(source.get("part32JnhkInformDate"), source.get("part32InformToJnhkDate"))
    return _first_text(
        getattr(source, "part32_jnhk_inform_date", None),
        getattr(source, "part32_inform_to_jnhk_date", None),
    )


def _build_related_acknowledge_snapshot(record: InternalChangeRequest) -> list[dict[str, Any]]:
    approvals = [
        approval
        for approval in (record.approvals or [])
        if approval.step_key == "related_manager_review" and approval.status == "approved" and approval.acted_at
    ]
    if not approvals:
        return []

    emails = sorted(
        {
            (approval.assignee_email or "").strip().lower()
            for approval in approvals
            if (approval.assignee_email or "").strip()
        }
    )
    users_by_email: dict[str, User] = {}
    if emails:
        users_by_email = {
            (user.email or "").strip().lower(): user
            for user in User.query.filter(func.lower(User.email).in_(emails)).all()
            if (user.email or "").strip()
        }

    snapshot: list[dict[str, Any]] = []
    for approval in sorted(
        approvals,
        key=lambda item: item.acted_at or datetime.min,
        reverse=True,
    ):
        email_key = (approval.assignee_email or "").strip().lower()
        matched_user = users_by_email.get(email_key)
        snapshot.append(
            {
                "id": approval.id,
                "name": matched_user.name if matched_user and matched_user.name else (approval.assignee_email or "Related manager"),
                "department": matched_user.department if matched_user and matched_user.department else "",
                "email": approval.assignee_email or "",
                "comment": approval.comment or "",
                "actedAt": approval.acted_at.isoformat() if approval.acted_at else None,
            }
        )
    return snapshot


def _validate_customer_form_part1(record: InternalChangeRequest) -> list[str]:
    missing: list[str] = []
    if not _has_text(record.customer_form_version):
        missing.append("Customer form version")
    meta = _load_json_field(record.customer_form_meta, {})
    if not _has_text(meta.get("pcnNo")):
        missing.append("PCN No.")
    part1_rows = _load_json_field(record.part1_review_rows, [])
    if not isinstance(part1_rows, list) or len(part1_rows) == 0:
        missing.append("Part 1 review table")
    return missing


def _validate_part32_required_fields(record: InternalChangeRequest) -> list[str]:
    missing: list[str] = []
    request_from_requester = (record.part32_request_from_requester or "").strip().lower()
    jnhk_approval = (record.jnhk_approval or "").strip().lower()
    gpcn_result = (record.part32_gpcn_approved_result or "").strip().lower()
    jnhk_inform_date = _effective_part32_jnhk_inform_date(record)

    if request_from_requester not in {"yes", "no"}:
        missing.append("Request from requester (Yes/No)")
    if request_from_requester == "yes" and not _has_text(jnhk_inform_date):
        missing.append("JNHK inform Date")

    if jnhk_approval == "need":
        if not _has_text(jnhk_inform_date):
            missing.append("JNHK inform Date")
        if gpcn_result not in {"approved", "conditional", "rejected"}:
            missing.append("JNHK G-PCN approved result")
        if gpcn_result in {"conditional", "rejected"} and not _has_text(record.part32_jnhk_remark):
            missing.append("Optional instruction/remark from JNHK")

    return missing


def _validate_part4_required_fields(record: InternalChangeRequest) -> list[str]:
    missing: list[str] = []
    inform_customer_required = (record.inform_customer_required or "").strip().lower()
    monitoring_required = (record.monitoring_request_required or "").strip().lower()
    followup_required = (record.followup_audit_required or "").strip().lower()
    closure_customer_result = (record.closure_customer_approval_result or "").strip().lower()
    closure_monitoring_result = (record.closure_monitoring_result_required or "").strip().lower()
    closure_followup_result = (record.closure_followup_audit_required or "").strip().lower()

    if not _has_text(record.closure_traceability_detail):
        missing.append("4.1 Changes implement date for traceability + detail")
    if not _has_text(record.closure_documents_updated_detail):
        missing.append("4.2 Documents updated + details")

    if inform_customer_required == "yes":
        if closure_customer_result not in {"yes", "no"}:
            missing.append("4.3 Customer approval result (ref 3.1.2)")
        if not _has_text(record.closure_customer_approval_detail):
            missing.append("4.3 Customer approval details")
    if monitoring_required == "yes":
        if closure_monitoring_result not in {"yes", "no"}:
            missing.append("4.4 Monitoring data result after change (ref 3.1.3)")
        if not _has_text(record.closure_monitoring_result_detail):
            missing.append("4.4 Monitoring data result details")
    if followup_required == "yes":
        if closure_followup_result not in {"yes", "no"}:
            missing.append("4.5 Follow-up/audit result (ref 3.1.4)")
        if not _has_text(record.closure_followup_audit_detail):
            missing.append("4.5 Follow-up/audit details")

    part4_signoff = _load_json_field(record.part4_closure_signoff, {})
    requester_sign = part4_signoff.get("requester", {}) if isinstance(part4_signoff, dict) else {}
    routing = part4_signoff.get("cqeRouting", {}) if isinstance(part4_signoff, dict) else {}
    if not _has_text(requester_sign.get("name")):
        missing.append("Part 4 requester sign-off")
    if (routing.get("reviewRequired") or "").strip().lower() not in {"yes", "no"}:
        missing.append("Need CQE/DEV approval?")

    return missing


def _notify_pending_step(record: InternalChangeRequest, force: bool = False) -> None:
    pending_or_hold = [
        approval
        for approval in (record.approvals or [])
        if approval.status in ("pending", "hold")
    ]
    if not pending_or_hold:
        return

    now = datetime.utcnow()
    active_order_index = min(approval.order_index for approval in pending_or_hold)
    active_approvals = [
        approval
        for approval in pending_or_hold
        if approval.order_index == active_order_index
    ]
    if not active_approvals:
        return
    if (
        not force
        and all(
            approval.last_notified_at and (now - approval.last_notified_at) < timedelta(minutes=5)
            for approval in active_approvals
        )
    ):
        return

    notification_prefix = f"Internal Change Request {record.doc_no or record.id} is waiting for your action"
    Notification.query.filter(
        Notification.title.like("[ICR] Pending approval -%"),
        Notification.message.like(f"{notification_prefix}%"),
    ).delete(synchronize_session=False)

    notified_emails: set[str] = set()
    for pending in active_approvals:
        assignee_email = pending.assignee_email or _get_assignee_email_for_step(record, pending.step_key)
        recipients = _find_notification_recipients(pending.assignee_role, assignee_email)
        if recipients:
            message = f"Internal Change Request {record.doc_no or record.id} is waiting for your action ({pending.step_label})."
            for user in recipients:
                user_email = (user.email or "").strip().lower()
                if not user_email or user_email in notified_emails:
                    continue
                notification = Notification(
                    user_email=user.email,
                    title=f"[ICR] Pending approval - {pending.step_label}",
                    message=message,
                )
                db.session.add(notification)
                _send_pending_step_email(user.email, record, pending)
                notified_emails.add(user_email)
        pending.last_notified_at = now


def _notify_followup_assignment(followup: InternalChangeFollowUp, record: InternalChangeRequest) -> None:
    recipients = _find_notification_recipients(None, followup.responsible)
    if not recipients:
        return
    message = (
        f"Follow-up task '{followup.item_type}' has been assigned for Internal Change Request "
        f"{record.doc_no or record.id}. Due date: {followup.due_date or 'not set'}."
    )
    for user in recipients:
        notification = Notification(
            user_email=user.email,
            title=f"[ICR] Follow-up assigned",
            message=message,
        )
        db.session.add(notification)


def _normalize_followup_status(followup: InternalChangeFollowUp) -> None:
    internal_change_service.normalize_followup_status(followup)


def _update_followup_status(record: InternalChangeRequest) -> None:
    internal_change_service.update_followup_status(record)


def _ensure_default_followups(record: InternalChangeRequest) -> list[InternalChangeFollowUp]:
    return internal_change_service.ensure_default_followups(record)


@internal_change_bp.route("/dashboard", methods=["GET"])
def internal_change_dashboard():
    limit = request.args.get("limit", type=int) or 6
    try:
        data = internal_change_service.get_dashboard(limit=limit)
        return jsonify(data), 200
    except InternalChangeServiceError as error:
        current_app.logger.error("Failed to load internal change dashboard: %s", error)
        return jsonify({"status": "error", "message": str(error)}), 500


@internal_change_bp.route("/health", methods=["GET"])
def internal_change_health():
    try:
        total = InternalChangeRequest.query.count()
        pending = (
            InternalChangeRequest.query.filter(InternalChangeRequest.status == "in_progress").count()
        )
        latest = (
            InternalChangeRequest.query.order_by(InternalChangeRequest.updated_at.desc().nullslast())
            .with_entities(InternalChangeRequest.updated_at)
            .first()
        )
        report_health_status("internal_change", True, backlog=int(pending or 0))
        return jsonify(
            {
                "status": "ok",
                "documents": total,
                "pending": int(pending or 0),
                "latestUpdate": latest.updated_at.isoformat() if latest and latest.updated_at else None,
            }
        ), 200
    except Exception as error:
        current_app.logger.error("Internal change health check failed: %s", error)
        report_health_status("internal_change", False)
        return jsonify({"status": "error", "message": str(error)}), 500


@internal_change_bp.route("/next-docno", methods=["GET"])
def get_next_doc_no():
    try:
        doc_no = _generate_icr_doc_no()
        db.session.commit()
        return jsonify({"doc_no": doc_no}), 200
    except (InternalChangeServiceError, IntegrityError, OperationalError) as exc:
        db.session.rollback()
        current_app.logger.warning("ICR next-docno failed: %s", exc)
        return jsonify({"message": "doc_no_allocation_failed"}), 503


@internal_change_bp.route("", methods=["GET"])
def list_change_requests():
    include_hidden = _coerce_bool(request.args.get("include_hidden"))
    query = InternalChangeRequest.query
    if not include_hidden:
        query = query.filter(InternalChangeRequest.is_hidden.is_(False))
    records = query.order_by(InternalChangeRequest.created_at.desc()).limit(200).all()
    return jsonify({"items": [record.to_dict() for record in records]}), 200


@internal_change_bp.route("", methods=["POST"])
def create_change_request():
    payload = request.get_json() or {}
    provided_doc_no = payload.get("docNo")
    if isinstance(provided_doc_no, str):
        provided_doc_no = provided_doc_no.strip() or None

    for attempt in range(CREATE_RETRY_LIMIT):
        try:
            doc_no = provided_doc_no or _generate_icr_doc_no()
            if not provided_doc_no:
                db.session.commit()
            change_request = _build_change_request(payload, doc_no)
            db.session.add(change_request)

            related_documents = payload.get("relatedDocuments") or []
            if isinstance(related_documents, list):
                _upsert_related_documents(change_request, related_documents)

            attachments = payload.get("attachments") or []
            if isinstance(attachments, list):
                _upsert_attachments(change_request, attachments)

            followups = payload.get("followups") or []
            if isinstance(followups, list):
                _upsert_followups(change_request, followups)

            db.session.commit()
        except InternalChangeServiceError as exc:
            db.session.rollback()
            current_app.logger.warning("ICR doc number allocation failed: %s", exc)
            return jsonify({"message": "doc_no_allocation_failed"}), 503
        except IntegrityError as exc:
            db.session.rollback()
            if provided_doc_no:
                current_app.logger.warning("ICR doc number conflict: %s", exc)
                return jsonify({"message": "doc_no_conflict"}), 409
            if attempt + 1 >= CREATE_RETRY_LIMIT:
                current_app.logger.warning("ICR doc number retries exceeded: %s", exc)
                return jsonify({"message": "doc_no_conflict"}), 409
            continue
        except OperationalError as exc:
            db.session.rollback()
            if _is_retryable_db_error(exc) and attempt + 1 < CREATE_RETRY_LIMIT:
                time.sleep(CREATE_RETRY_DELAY * (attempt + 1))
                continue
            current_app.logger.error("ICR create failed: %s", exc)
            return jsonify({"message": "db_error"}), 503

        record_audit_log(
            "internal_change",
            "create_request",
            actor_email=(payload.get("requesterEmail") or "").lower() or None,
            actor_name=payload.get("requesterName"),
            reference=change_request.doc_no,
            description="Created internal change request",
            metadata={"status": change_request.status},
        )

        return jsonify({"message": "created", "item": change_request.to_dict()}), 201

    return jsonify({"message": "doc_no_conflict"}), 409


@internal_change_bp.route("/<int:request_id>", methods=["GET"])
def get_change_request(request_id: int):
    record = InternalChangeRequest.query.get(request_id)
    if not record:
        return jsonify({"message": "not_found"}), 404
    return jsonify(record.to_dict()), 200


@internal_change_bp.route("/<int:request_id>", methods=["PATCH"])
@token_required
def update_change_request(current_user, request_id: int):
    record = InternalChangeRequest.query.get(request_id)
    if not record:
        return jsonify({"message": "not_found"}), 404

    payload = request.get_json() or {}
    editable_payload_keys = _editable_payload_keys_for_current_user(record, current_user)
    if editable_payload_keys is not None:
        allowed_key_set = set(editable_payload_keys) | WORKFLOW_UPDATE_AUDIT_FIELDS
        payload = {key: value for key, value in payload.items() if key in allowed_key_set}
        requested_edit_keys = {
            key for key in payload.keys()
            if key not in WORKFLOW_UPDATE_AUDIT_FIELDS
        }
        if not requested_edit_keys:
            return (
                jsonify(
                    {
                        "message": "no_editable_fields",
                        "error": "No editable workflow fields were provided for this role.",
                    }
                ),
                400,
            )

    allowed_payload_keys = (
        set(payload.keys())
        if editable_payload_keys is None
        else {key for key in payload.keys() if key in editable_payload_keys}
    )
    scalar_payload_keys = set(allowed_payload_keys) - {"customerFormMeta", "part3SignoffMatrix", "part4ClosureSignoff"}

    previous_monitor_required = record.monitor_required
    previous_customer_required = record.customer_approval_required
    try:
        current_part3_signoff_matrix = (
            json.loads(record.part3_signoff_matrix)
            if (record.part3_signoff_matrix or "").strip()
            else {}
        )
    except Exception:
        current_part3_signoff_matrix = {}
    if not isinstance(current_part3_signoff_matrix, dict):
        current_part3_signoff_matrix = {}
    try:
        current_part4_closure_signoff = (
            json.loads(record.part4_closure_signoff)
            if (record.part4_closure_signoff or "").strip()
            else {}
        )
    except Exception:
        current_part4_closure_signoff = {}
    if not isinstance(current_part4_closure_signoff, dict):
        current_part4_closure_signoff = {}
    try:
        current_customer_form_meta = (
            json.loads(record.customer_form_meta)
            if (record.customer_form_meta or "").strip()
            else {}
        )
    except Exception:
        current_customer_form_meta = {}
    if not isinstance(current_customer_form_meta, dict):
        current_customer_form_meta = {}

    field_map = {
        "revision": ("revision", lambda v: v),
        "parentRequestId": ("parent_request_id", lambda v: v),
        "requesterId": ("requester_id", lambda v: v),
        "requesterName": ("requester_name", lambda v: v),
        "requesterEmail": ("requester_email", lambda v: v),
        "requesterDepartment": ("requester_department", lambda v: v),
        "issueDate": ("issue_date", lambda v: v),
        "modelName": ("model_name", lambda v: v),
        "customerName": ("customer_name", lambda v: v),
        "partNo": ("part_no", lambda v: v),
        "detailOfChange": ("detail_of_change", lambda v: v),
        "reasonOfChange": ("reason_of_change", lambda v: v),
        "applyToOtherSites": ("apply_to_other_sites", lambda v: v),
        "jnhkApproval": ("jnhk_approval", lambda v: v),
        "askForApprovedBeforeChange": ("ask_for_approved_before_change", _coerce_bool),
        "planEffectiveDate": ("plan_effective_date", lambda v: v),
        "implementedDate": ("implemented_date", lambda v: v),
        "implementBeforeApproved": ("implement_before_approved", _coerce_bool),
        "reasonImplementBeforeApproved": ("reason_implement_before_approved", lambda v: v),
        "urgencyType": ("urgency_type", lambda v: v),
        "specificImpact": ("specific_impact", lambda v: v),
        "changeClassification": ("change_classification", lambda v: v),
        "trialBeforeChange": ("trial_before_change", lambda v: v),
        "trialPlanDate": ("trial_plan_date", lambda v: v),
        "expectedPermanentDate": ("expected_permanent_date", lambda v: v),
        "requesterSectionRemark": ("requester_section_remark", lambda v: v),
        "requesterSectionCheckedBy": ("requester_section_checked_by", lambda v: v),
        "requesterSectionCheckedAt": ("requester_section_checked_at", lambda v: v),
        "status": ("status", lambda v: v),
        "currentStep": ("current_step", lambda v: v),
        "phase": ("phase", lambda v: _normalize_phase(v, default=record.phase or "request")),
        "phaseStatus": ("phase_status", lambda v: _normalize_phase_status(v, default=record.phase_status or "draft")),
        "phaseStep": ("phase_step", lambda v: v),
        "pendingReason": ("pending_reason", lambda v: v),
        "cancelReason": ("cancel_reason", lambda v: v),
        "implementSubmittedAt": ("implement_submitted_at", _coerce_datetime),
        "closureSubmittedAt": ("closure_submitted_at", _coerce_datetime),
        "jnhkSubmittedAt": ("jnhk_submitted_at", _coerce_datetime),
        "jnhkResultDate": ("jnhk_result_date", lambda v: v),
        "monitorRequired": ("monitor_required", _coerce_bool),
        "followupStatus": ("followup_status", lambda v: v),
        "isHidden": ("is_hidden", _coerce_bool),
        "siteName": ("site_name", lambda v: v),
        "routePlan": ("route_plan", lambda v: _dump_json(v) if v is not None else None),
        "impactedUnits": ("impacted_units", lambda v: _dump_json(v) if v is not None else None),
        "controlRank": ("control_rank", lambda v: v),
        "execReviewRequired": ("exec_review_required", _coerce_bool),
        "execReviewStatus": ("exec_review_status", lambda v: v),
        "fgmComment": ("fgm_comment", lambda v: v),
        "fgmSignedAt": ("fgm_signed_at", _coerce_datetime),
        "vpComment": ("vp_comment", lambda v: v),
        "vpSignedAt": ("vp_signed_at", _coerce_datetime),
        "jnhkReference": ("jnhk_reference", lambda v: v),
        "jnhkSentAt": ("jnhk_sent_at", lambda v: v),
        "jnhkApprovedAt": ("jnhk_approved_at", lambda v: v),
        "jnhkResult": ("jnhk_result", lambda v: v),
        "jnhkComment": ("jnhk_comment", lambda v: v),
        "customerApprovalRequired": ("customer_approval_required", _coerce_bool),
        "customerApprovalStatus": ("customer_approval_status", lambda v: v),
        "customerApprovalDate": ("customer_approval_date", lambda v: v),
        "customerApprovalReference": ("customer_approval_reference", lambda v: v),
        "customerApprovalComment": ("customer_approval_comment", lambda v: v),
        "monitoringPlanNote": ("monitoring_plan_note", lambda v: v),
        "qaCloseoutStatus": ("qa_closeout_status", lambda v: v),
        "qaCloseoutComment": ("qa_closeout_comment", lambda v: v),
        "qaCloseoutCompletedAt": ("qa_closeout_completed_at", _coerce_datetime),
        "qaCloseoutCompletedBy": ("qa_closeout_completed_by", lambda v: v),
        "qualityImpactResult": ("quality_impact_result", lambda v: v),
        "qualityImpactReason": ("quality_impact_reason", lambda v: v),
        "informCustomerRequired": ("inform_customer_required", lambda v: v),
        "informCustomerRemark": ("inform_customer_remark", lambda v: v),
        "monitoringRequestRequired": ("monitoring_request_required", lambda v: v),
        "monitoringRequestDetail": ("monitoring_request_detail", lambda v: v),
        "followupAuditRequired": ("followup_audit_required", lambda v: v),
        "followupAuditDetail": ("followup_audit_detail", lambda v: v),
        "part32RequestFromRequester": ("part32_request_from_requester", lambda v: v),
        "part32InformToJnhkDate": ("part32_inform_to_jnhk_date", lambda v: v),
        "part32JnhkInformDate": ("part32_jnhk_inform_date", lambda v: v),
        "part32GpcnApprovedResult": ("part32_gpcn_approved_result", lambda v: v),
        "part32JnhkRemark": ("part32_jnhk_remark", lambda v: v),
        "closureTraceabilityDetail": ("closure_traceability_detail", lambda v: v),
        "closureDocumentsUpdatedDetail": ("closure_documents_updated_detail", lambda v: v),
        "closureCustomerApprovalResult": ("closure_customer_approval_result", lambda v: v),
        "closureCustomerApprovalDetail": ("closure_customer_approval_detail", lambda v: v),
        "closureMonitoringResultRequired": ("closure_monitoring_result_required", lambda v: v),
        "closureMonitoringResultDetail": ("closure_monitoring_result_detail", lambda v: v),
        "closureFollowupAuditRequired": ("closure_followup_audit_required", lambda v: v),
        "closureFollowupAuditDetail": ("closure_followup_audit_detail", lambda v: v),
        "customerFormVersion": ("customer_form_version", lambda v: v),
        "customerFormMeta": ("customer_form_meta", lambda v: _dump_json(v) if v is not None else None),
        "part1ConcernedSections": ("part1_concerned_sections", lambda v: _dump_json(v) if v is not None else None),
        "part1ReviewRows": ("part1_review_rows", lambda v: _dump_json(v) if v is not None else None),
        "part2ReviewRows": ("part2_review_rows", lambda v: _dump_json(v) if v is not None else None),
        "part3SignoffMatrix": ("part3_signoff_matrix", lambda v: _dump_json(v) if v is not None else None),
        "part4ClosureSignoff": ("part4_closure_signoff", lambda v: _dump_json(v) if v is not None else None),
        "theme": ("theme", lambda v: v),
        "projectName": ("project_name", lambda v: v),
        "periodStart": ("period_start", lambda v: v),
        "periodEnd": ("period_end", lambda v: v),
        "manHours": ("man_hours", lambda v: v),
        "cost": ("cost", lambda v: v),
        "purpose": ("purpose", lambda v: v),
        "challenges": ("challenges", lambda v: v),
        "internalEvaluation": ("internal_evaluation", lambda v: _dump_json(v) if v is not None else None),
        "relatedDepartments": ("related_departments", lambda v: v),
        "specialNotes": ("special_notes", lambda v: v),
    }

    for payload_key, (attr, transform) in field_map.items():
        if payload_key in scalar_payload_keys:
            setattr(record, attr, transform(payload.get(payload_key)))

    if "part32JnhkInformDate" in scalar_payload_keys or "part32InformToJnhkDate" in scalar_payload_keys:
        effective_part32_date = _effective_part32_jnhk_inform_date(payload)
        record.part32_jnhk_inform_date = effective_part32_date
        record.part32_inform_to_jnhk_date = effective_part32_date

    if "customerFormMeta" in allowed_payload_keys:
        actor_email = (getattr(current_user, "email", None) or "").strip().lower()
        requester_email = (record.requester_email or "").strip().lower()
        actor_roles = _derived_internal_change_roles_for_user(current_user)
        incoming_customer_meta = payload.get("customerFormMeta")
        if "admin" in actor_roles or (actor_email and requester_email and actor_email == requester_email):
            record.customer_form_meta = _dump_json(incoming_customer_meta) if incoming_customer_meta is not None else None
        elif isinstance(incoming_customer_meta, dict):
            record.customer_form_meta = _dump_json(
                _merge_nested_json_dict(current_customer_form_meta, incoming_customer_meta)
            )

    if "part3SignoffMatrix" in allowed_payload_keys:
        if "admin" in _derived_internal_change_roles_for_user(current_user):
            record.part3_signoff_matrix = _dump_json(payload.get("part3SignoffMatrix")) if payload.get("part3SignoffMatrix") is not None else None
        else:
            filtered_part3 = _filter_part3_signoff_matrix_for_current_user(
                record,
                current_user,
                payload.get("part3SignoffMatrix"),
            )
            merged_part3 = copy.deepcopy(current_part3_signoff_matrix)
            for group_key, group_payload in filtered_part3.items():
                current_group = merged_part3.get(group_key)
                if not isinstance(current_group, dict):
                    current_group = {}
                current_group.update(group_payload)
                merged_part3[group_key] = current_group
            record.part3_signoff_matrix = _dump_json(merged_part3)

    if "part4ClosureSignoff" in allowed_payload_keys:
        actor_email = (getattr(current_user, "email", None) or "").strip().lower()
        requester_email = (record.requester_email or "").strip().lower()
        actor_roles = _derived_internal_change_roles_for_user(current_user)
        if "admin" in actor_roles or (actor_email and requester_email and actor_email == requester_email):
            record.part4_closure_signoff = _dump_json(payload.get("part4ClosureSignoff")) if payload.get("part4ClosureSignoff") is not None else None
        else:
            filtered_part4 = _filter_part4_signoff_for_current_user(
                record,
                current_user,
                payload.get("part4ClosureSignoff"),
            )
            merged_part4 = copy.deepcopy(current_part4_closure_signoff)
            for group_key, group_payload in filtered_part4.items():
                current_group = merged_part4.get(group_key)
                if not isinstance(current_group, dict):
                    current_group = {}
                current_group.update(group_payload)
                merged_part4[group_key] = current_group
            record.part4_closure_signoff = _dump_json(merged_part4)

    if "controlItems" in allowed_payload_keys:
        record.control_items = _dump_json(payload.get("controlItems"))
    if "implementedProcesses" in allowed_payload_keys:
        record.implemented_processes = _dump_json(payload.get("implementedProcesses"))
    if "jnhkConditions" in allowed_payload_keys:
        record.jnhk_conditions = _dump_json(payload.get("jnhkConditions"))

    related_documents = payload.get("relatedDocuments") if "relatedDocuments" in allowed_payload_keys else None
    if isinstance(related_documents, list):
        _upsert_related_documents(record, related_documents)

    attachments = payload.get("attachments") if "attachments" in allowed_payload_keys else None
    if isinstance(attachments, list):
        _upsert_attachments(record, attachments)

    followups = payload.get("followups") if "followups" in allowed_payload_keys else None
    if isinstance(followups, list):
        _upsert_followups(record, followups)

    if record.monitor_required and not previous_monitor_required:
        created_followups = _ensure_default_followups(record)
    else:
        created_followups = []
    need_customer_notify = False

    record.updated_at = datetime.utcnow()
    if record.approvals:
        _sync_approval_flow(record)
        _realign_current_phase_after_update(record)
    _update_followup_status(record)

    db.session.commit()

    response_data = record.to_dict()
    record_audit_log(
        "internal_change",
        "update_request",
        actor_email=(
            payload.get("updatedByEmail")
            or getattr(current_user, "email", None)
            or payload.get("requesterEmail")
            or ""
        ).lower()
        or None,
        actor_name=payload.get("updatedBy") or getattr(current_user, "name", None) or payload.get("requesterName"),
        reference=record.doc_no,
        description="Updated internal change request",
        metadata={"status": record.status, "currentStep": record.current_step},
    )

    deferred = []
    if created_followups:
        fids = [f.id for f in created_followups]
        deferred.append(lambda rec, ids=fids: [
            _notify_followup_assignment(f, rec)
            for f in (rec.followups or []) if f.id in ids
        ])
    if need_customer_notify:
        deferred.append(lambda rec: _notify_state_change(rec, "customer_required"))
    if deferred:
        _run_deferred_notifications(record.id, deferred)

    return jsonify({"message": "updated", "item": response_data}), 200


@internal_change_bp.route("/<int:request_id>/submit", methods=["POST"])
def submit_change_request(request_id: int):
    record = InternalChangeRequest.query.get(request_id)
    if not record:
        return jsonify({"message": "not_found"}), 404

    missing_part1_fields = []
    if not (record.urgency_type or "").strip():
        missing_part1_fields.append("Urgency type")
    if not (record.specific_impact or "").strip():
        missing_part1_fields.append("Specific impact")
    if not (record.change_classification or "").strip():
        missing_part1_fields.append("Change classification")
    if missing_part1_fields:
        return (
            jsonify(
                {
                    "message": "missing_part1_fields",
                    "error": "Missing required Part 1 fields.",
                    "missing": missing_part1_fields,
                }
            ),
            400,
        )

    missing_contacts = _validate_required_route_contacts(
        record, ["chief", "requestManager", "dgm", "jCoordinator"], prefer_part4_signoff=True
    )
    if missing_contacts:
        return (
            jsonify(
                {
                    "message": "missing_route_contacts",
                    "error": "Missing required approval routing contacts.",
                    "missing": missing_contacts,
                }
            ),
            400,
        )

    record.status = "submitted"
    _set_phase_state(record, phase="request", phase_status="in_progress")
    _ensure_approval_flow(record)
    created_followups = _ensure_default_followups(record)
    _advance_request(record, on_submit=True)
    record.phase_step = record.current_step or "chief_review"
    record.updated_at = datetime.utcnow()
    _update_followup_status(record)

    db.session.commit()

    response_data = record.to_dict()
    record_audit_log(
        "internal_change",
        "submit_request",
        actor_email=(record.requester_email or "").lower() or None,
        actor_name=record.requester_name,
        reference=record.doc_no,
        description="Submitted internal change request",
        metadata={"status": record.status},
    )

    followup_ids = [f.id for f in created_followups]
    _run_deferred_notifications(record.id, [
        lambda rec, fids=followup_ids: [
            _notify_followup_assignment(f, rec)
            for f in (rec.followups or []) if f.id in fids
        ],
        lambda rec: _notify_pending_step(rec),
        lambda rec: _notify_state_change(rec, "submitted"),
    ])

    return jsonify({"message": "submitted", "item": response_data}), 200


def _ensure_approval_flow(record: InternalChangeRequest) -> None:
    _sync_approval_flow(record)


def _advance_request(record: InternalChangeRequest, on_submit: bool = False) -> None:
    approvals = sorted(record.approvals, key=lambda item: item.order_index)
    if not approvals:
        record.current_step = "draft"
        record.status = "draft"
        return

    if any(approval.status == "rejected" for approval in approvals):
        record.current_step = "rejected"
        record.status = "rejected"
        if (record.phase or "") != "cancelled":
            _set_phase_state(record, phase_status="rejected", phase_step="rejected")
        return

    # "hold" blocks like "pending" – current step stays until approver approves/rejects
    pending_or_hold = [a for a in approvals if a.status in ("pending", "hold")]
    if not pending_or_hold:
        upcoming = next(
            (a for a in approvals if a.status in {"upcoming", None}), None
        )
        if upcoming:
            # If this is a multi-assignee step, allow all approvers to be pending
            # at the same time so everyone can acknowledge immediately.
            if upcoming.step_key in {"related_manager_review", "chief_review", "request_manager_review"}:
                for a in approvals:
                    if a.step_key == upcoming.step_key and a.status in {"upcoming", None}:
                        a.status = "pending"
                pending_or_hold = [
                    a
                    for a in approvals
                    if a.step_key == upcoming.step_key and a.status in {"pending", "hold"}
                ]
            else:
                upcoming.status = "pending"
                pending_or_hold = [upcoming]

    if pending_or_hold:
        next_step = pending_or_hold[0]
        record.current_step = next_step.step_key
        if next_step.status == "hold":
            _set_phase_state(record, phase_status="pending", phase_step=next_step.step_key)
        else:
            _set_phase_state(record, phase_status="in_progress", phase_step=next_step.step_key)
        if next_step.step_key == "qa_registration":
            record.status = "pending_qa_registration"
        else:
            record.status = "in_review" if not on_submit else "submitted"
        return

    record.current_step = "completed"
    record.status = "completed"
    if (record.phase or "").strip().lower() == "closure":
        _set_phase_state(record, phase="completed", phase_status="approved", phase_step="completed")
    elif (record.phase or "").strip().lower() not in {"cancelled", "completed"}:
        _set_phase_state(record, phase_status="approved", phase_step="completed")


@internal_change_bp.route("/<int:request_id>/phase/implement/submit", methods=["POST"])
def submit_implement_phase(request_id: int):
    record = InternalChangeRequest.query.get(request_id)
    if not record:
        return jsonify({"message": "not_found"}), 404
    payload = request.get_json() or {}
    actor_role = _resolve_actor_role(payload, record)
    if not _has_role_permission("submit_implement_phase", actor_role):
        return jsonify({"message": "forbidden", "error": "Role is not allowed to submit implement phase."}), 403
    if (record.status or "").lower() in {"cancelled"} or (record.phase or "").lower() == "cancelled":
        return jsonify({"message": "invalid_state", "error": "Cancelled request cannot submit implement phase."}), 400

    missing_contacts = _validate_required_route_contacts(
        record, ["chief", "requestManager", "dgm", "jCoordinator"], prefer_part4_signoff=True
    )
    if missing_contacts:
        return (
            jsonify(
                {
                    "message": "missing_route_contacts",
                    "error": "Missing required approval routing contacts for Part 2.",
                    "missing": missing_contacts,
                }
            ),
            400,
        )

    customer_meta = _load_json_field(record.customer_form_meta, {})
    if not isinstance(customer_meta, dict):
        customer_meta = {}
    customer_meta["part1RelatedAcknowledgeHistory"] = _build_related_acknowledge_snapshot(record)
    record.customer_form_meta = json.dumps(customer_meta)

    record.implement_submitted_at = datetime.utcnow()
    record.pending_reason = None
    pending_step = _prepare_phase_loop(record, REQUEST_LOOP_STEPS)
    _set_phase_state(record, phase="implement", phase_status="in_progress", phase_step=pending_step or "implement_submitted")
    if pending_step:
        record.current_step = pending_step
    record.status = "in_review"
    record.updated_at = datetime.utcnow()
    db.session.commit()

    response_data = record.to_dict()
    _run_deferred_notifications(record.id, [
        lambda rec: _notify_pending_step(rec),
        lambda rec: _notify_state_change(rec, "implement_submitted"),
    ])
    return jsonify({"message": "implement_submitted", "item": response_data}), 200


@internal_change_bp.route("/<int:request_id>/phase/closure/submit", methods=["POST"])
def submit_closure_phase(request_id: int):
    record = InternalChangeRequest.query.get(request_id)
    if not record:
        return jsonify({"message": "not_found"}), 404
    payload = request.get_json() or {}
    actor_role = _resolve_actor_role(payload, record)
    if not _has_role_permission("submit_closure_phase", actor_role):
        return jsonify({"message": "forbidden", "error": "Role is not allowed to submit closure phase."}), 403
    if (record.status or "").lower() in {"cancelled"} or (record.phase or "").lower() == "cancelled":
        return jsonify({"message": "invalid_state", "error": "Cancelled request cannot submit closure phase."}), 400

    missing_contacts = _validate_required_route_contacts(
        record, ["chief", "requestManager", "dgm", "jCoordinator"], prefer_part4_signoff=True
    )
    if missing_contacts:
        return (
            jsonify(
                {
                    "message": "missing_route_contacts",
                    "error": "Missing required approval routing contacts for Part 4.",
                    "missing": missing_contacts,
                }
            ),
            400,
        )

    missing_part32_fields = _validate_part32_required_fields(record)
    if missing_part32_fields:
        return (
            jsonify(
                {
                    "message": "missing_part32_fields",
                    "error": "Missing required Part 3.2 fields.",
                    "missing": missing_part32_fields,
                }
            ),
            400,
        )

    missing_part4_fields = _validate_part4_required_fields(record)
    if missing_part4_fields:
        return (
            jsonify(
                {
                    "message": "missing_part4_fields",
                    "error": "Missing required Part 4 fields.",
                    "missing": missing_part4_fields,
                }
            ),
            400,
        )

    record.closure_submitted_at = datetime.utcnow()
    record.pending_reason = None
    closure_step_keys = REQUEST_SECTION_STEPS + (CLOSURE_CQE_STEPS if _closure_requires_cqe_review(record) else ())
    pending_step = _prepare_phase_loop(record, closure_step_keys)
    _set_phase_state(record, phase="closure", phase_status="in_progress", phase_step=pending_step or "closure_submitted")
    if pending_step:
        record.current_step = pending_step
    record.status = "in_review"
    record.updated_at = datetime.utcnow()
    db.session.commit()

    response_data = record.to_dict()
    _run_deferred_notifications(record.id, [
        lambda rec: _notify_pending_step(rec),
        lambda rec: _notify_state_change(rec, "closure_submitted"),
    ])
    return jsonify({"message": "closure_submitted", "item": response_data}), 200


@internal_change_bp.route("/<int:request_id>/review/routing/submit", methods=["POST"])
def submit_review_routing(request_id: int):
    record = InternalChangeRequest.query.get(request_id)
    if not record:
        return jsonify({"message": "not_found"}), 404
    payload = request.get_json() or {}
    actor_role = _resolve_actor_role(payload, record)
    if not _has_role_permission("submit_review_routing", actor_role):
        return jsonify({"message": "forbidden", "error": "Role is not allowed to submit review routing."}), 403
    if (record.phase or "").lower() in {"cancelled", "completed"}:
        return jsonify({"message": "invalid_state", "error": "Closed request cannot update review routing."}), 400

    current_step_key = (record.current_step or record.phase_step or "").strip().lower()
    if current_step_key != "requester_review_routing":
        return jsonify({"message": "invalid_state", "error": "Review routing is not waiting for requester action."}), 400

    jnhk_approval = (record.jnhk_approval or "").strip().lower()
    if jnhk_approval not in {"need", "no_need"}:
        return jsonify({"message": "missing_review_routing", "error": "Please select Need JNHK approval before submitting."}), 400

    _sync_approval_flow(record)
    phase_complete = _advance_within_phase(record)
    if phase_complete:
        _set_phase_state(record, phase="review", phase_status="approved", phase_step="review_complete")
        record.current_step = "review_complete"
        record.status = "in_review"
    else:
        _set_phase_state(record, phase="review", phase_status="in_progress", phase_step=record.current_step or record.phase_step)
        record.status = "in_review"

    record.pending_reason = None
    record.updated_at = datetime.utcnow()
    db.session.commit()

    response_data = record.to_dict()
    deferred_notifications = [lambda rec: _notify_pending_step(rec)]
    if phase_complete:
        deferred_notifications.append(
            lambda rec: _notify_state_change(
                rec,
                "review_routing_submitted",
                extra={"step": "Requester review routing / notification", "stepKey": "requester_review_routing"},
            )
        )
    _run_deferred_notifications(record.id, deferred_notifications)
    return jsonify({"message": "review_routing_submitted", "item": response_data}), 200


@internal_change_bp.route("/<int:request_id>/pending-back", methods=["POST"])
def pending_back_to_requester(request_id: int):
    record = InternalChangeRequest.query.get(request_id)
    if not record:
        return jsonify({"message": "not_found"}), 404
    payload = request.get_json() or {}
    actor_role = _resolve_actor_role(payload, record)
    if not _has_role_permission("pending_back", actor_role):
        return jsonify({"message": "forbidden", "error": "Role is not allowed to send pending back."}), 403
    reason = (payload.get("reason") or "").strip()
    if not reason:
        return jsonify({"message": "reason_required"}), 400
    if (record.phase or "").lower() in {"cancelled", "completed"}:
        return jsonify({"message": "invalid_state", "error": "Request already closed."}), 400

    record.pending_reason = reason
    _set_phase_state(record, phase_status="pending", phase_step="requester_revision")
    if (record.status or "").strip().lower() not in {"draft"}:
        record.status = "in_review"
    record.current_step = "requester_revision"
    record.updated_at = datetime.utcnow()
    db.session.commit()

    response_data = record.to_dict()
    _run_deferred_notifications(record.id, [
        lambda rec, r=reason: _notify_state_change(rec, "pending_back", extra={"reason": r}),
    ])
    return jsonify({"message": "pending_back", "item": response_data}), 200


@internal_change_bp.route("/<int:request_id>/cancel", methods=["POST"])
def cancel_change_request(request_id: int):
    record = InternalChangeRequest.query.get(request_id)
    if not record:
        return jsonify({"message": "not_found"}), 404
    payload = request.get_json() or {}
    actor_role = _resolve_actor_role(payload, record)
    if not _has_role_permission("cancel_request", actor_role):
        return jsonify({"message": "forbidden", "error": "Role is not allowed to cancel request."}), 403
    reason = (payload.get("reason") or "").strip()
    if not reason:
        return jsonify({"message": "reason_required"}), 400
    if (record.phase or "").lower() == "completed":
        return jsonify({"message": "invalid_state", "error": "Completed request cannot be cancelled."}), 400

    record.cancel_reason = reason
    record.status = "cancelled"
    record.current_step = "cancelled"
    _set_phase_state(record, phase="cancelled", phase_status="cancelled", phase_step="cancelled")
    record.updated_at = datetime.utcnow()
    db.session.commit()

    response_data = record.to_dict()
    _run_deferred_notifications(record.id, [
        lambda rec, r=reason: _notify_state_change(rec, "cancelled", extra={"reason": r}),
    ])
    return jsonify({"message": "cancelled", "item": response_data}), 200


@internal_change_bp.route("/<int:request_id>/delete", methods=["POST"])
def delete_change_request(request_id: int):
    record = InternalChangeRequest.query.get(request_id)
    if not record:
        return jsonify({"message": "not_found"}), 404

    payload = request.get_json() or {}
    actor_role = _resolve_actor_role(payload, record)
    if not _has_role_permission("delete_request", actor_role):
        return jsonify({"message": "forbidden", "error": "Role is not allowed to delete request."}), 403

    reference = record.doc_no or str(record.id)
    db.session.delete(record)
    db.session.commit()

    record_audit_log(
        "internal_change",
        "delete_request",
        actor_email=(payload.get("actorEmail") or "").lower() or None,
        actor_role=actor_role,
        reference=reference,
        description="Deleted internal change request",
    )

    return jsonify({"message": "deleted"}), 200


@internal_change_bp.route("/<int:request_id>/jnhk/submit", methods=["POST"])
def submit_jnhk_by_pcn(request_id: int):
    record = InternalChangeRequest.query.get(request_id)
    if not record:
        return jsonify({"message": "not_found"}), 404
    payload = request.get_json() or {}
    actor_role = _resolve_actor_role(payload, record)
    if not _has_role_permission("submit_jnhk", actor_role):
        return jsonify({"message": "forbidden", "error": "Role is not allowed to submit JNHK."}), 403
    if (record.phase or "").lower() in {"cancelled", "completed"}:
        return jsonify({"message": "invalid_state", "error": "Closed request cannot submit to JNHK."}), 400

    record.jnhk_submitted_at = datetime.utcnow()
    record.jnhk_approval = "need"
    _set_phase_state(record, phase="review", phase_status="in_progress", phase_step="jnhk_submitted")
    record.updated_at = datetime.utcnow()
    db.session.commit()

    response_data = record.to_dict()
    _run_deferred_notifications(record.id, [
        lambda rec: _notify_state_change(rec, "jnhk_submitted"),
    ])
    return jsonify({"message": "jnhk_submitted", "item": response_data}), 200


@internal_change_bp.route("/<int:request_id>/jnhk/result", methods=["POST"])
def update_jnhk_result(request_id: int):
    record = InternalChangeRequest.query.get(request_id)
    if not record:
        return jsonify({"message": "not_found"}), 404
    payload = request.get_json() or {}
    actor_role = _resolve_actor_role(payload, record)
    if not _has_role_permission("jnhk_result", actor_role):
        return jsonify({"message": "forbidden", "error": "Role is not allowed to update JNHK result."}), 403
    result = (payload.get("result") or "").strip().lower()
    if result not in {"approved", "conditional", "rejected"}:
        return jsonify({"message": "invalid_result"}), 400

    record.jnhk_result = result
    record.jnhk_result_date = payload.get("resultDate") or datetime.utcnow().strftime("%Y-%m-%d")
    record.jnhk_comment = payload.get("comment") or record.jnhk_comment
    _set_phase_state(record, phase="review", phase_status="in_progress", phase_step="jnhk_result_recorded")
    record.updated_at = datetime.utcnow()
    db.session.commit()

    response_data = record.to_dict()
    result_date = record.jnhk_result_date
    _run_deferred_notifications(record.id, [
        lambda rec, r=result, rd=result_date: _notify_state_change(
            rec, "jnhk_result_updated", extra={"result": r, "resultDate": rd},
        ),
    ])
    return jsonify({"message": "jnhk_result_updated", "item": response_data}), 200


@internal_change_bp.route("/<int:request_id>/part32/export-excel", methods=["GET"])
def export_part32_excel(request_id: int):
    """Export Part 3.2 as Excel template for JNHK (Japan) to fill offline. Staff send by email; JNHK return file for import."""
    record = InternalChangeRequest.query.get(request_id)
    if not record:
        return jsonify({"message": "not_found"}), 404
    try:
        workbook_bytes = build_part32_workbook(record)
    except Exception as exc:
        current_app.logger.exception("Part 3.2 Excel export failed")
        return jsonify({"message": "export_failed", "error": str(exc)}), 500
    doc_no = (record.doc_no or f"icr-{record.id}").replace("/", "-")
    filename = f"Part32_G-PCN_{doc_no}.xlsx"
    return Response(
        workbook_bytes.getvalue(),
        mimetype="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f"attachment; filename={filename}"},
    )


@internal_change_bp.route("/<int:request_id>/part32/import-excel", methods=["POST"])
def import_part32_excel(request_id: int):
    """Import filled Part 3.2 Excel from JNHK: update Part 3.2 fields and save stamp images."""
    record = InternalChangeRequest.query.get(request_id)
    if not record:
        return jsonify({"message": "not_found"}), 404
    payload = request.get_json(silent=True) or {}
    if not payload and request.form:
        payload = {
            "actorEmail": request.form.get("actorEmail") or "",
            "actorRole": request.form.get("actorRole") or "",
        }
    actor_role = _resolve_actor_role(payload, record)
    if not _has_role_permission("edit_request", actor_role) and actor_role != "admin":
        return jsonify({"message": "forbidden", "error": "Not allowed to import Part 3.2."}), 403
    file_storage = request.files.get("file")
    if not file_storage or not getattr(file_storage, "filename", ""):
        return jsonify({"message": "file_required", "error": "Upload an Excel file (Part 3.2 filled by JNHK)."}), 400
    raw = file_storage.read()
    if not raw:
        return jsonify({"message": "file_empty", "error": "File is empty."}), 400

    def save_stamp(role_key: str, image_bytes: bytes, mime: str):
        path = store_upload_bytes(image_bytes, mime=mime)
        return path or ""

    try:
        field_updates, _stamp_urls = parse_part32_workbook(io.BytesIO(raw), save_image_callback=save_stamp)
    except Exception as exc:
        current_app.logger.exception("Part 3.2 Excel import parse failed")
        return jsonify({"message": "import_failed", "error": str(exc)}), 400

    if not field_updates:
        return jsonify({"message": "no_data", "error": "No Part 3.2 data found in file."}), 400

    # Merge part3SignoffMatrix with existing (don't overwrite other roles)
    part3 = field_updates.get("part3SignoffMatrix")
    if isinstance(part3, dict) and "jnhk" in part3:
        try:
            current_matrix = json.loads(record.part3_signoff_matrix) if (record.part3_signoff_matrix or "").strip() else {}
        except Exception:
            current_matrix = {}
        if not isinstance(current_matrix, dict):
            current_matrix = {}
        current_matrix["jnhk"] = part3["jnhk"]
        record.part3_signoff_matrix = _dump_json(current_matrix)
        del field_updates["part3SignoffMatrix"]

    # Apply scalar Part 3.2 fields
    if field_updates.get("part32RequestFromRequester") is not None:
        record.part32_request_from_requester = field_updates["part32RequestFromRequester"]
    if field_updates.get("part32JnhkInformDate") is not None or field_updates.get("part32InformToJnhkDate") is not None:
        effective_part32_date = _effective_part32_jnhk_inform_date(field_updates)
        record.part32_jnhk_inform_date = effective_part32_date
        record.part32_inform_to_jnhk_date = effective_part32_date
    if field_updates.get("part32GpcnApprovedResult") is not None:
        record.part32_gpcn_approved_result = field_updates["part32GpcnApprovedResult"]
    if field_updates.get("part32JnhkRemark") is not None:
        record.part32_jnhk_remark = field_updates["part32JnhkRemark"]

    record.updated_at = datetime.utcnow()
    db.session.commit()
    record_audit_log(
        "internal_change",
        "part32_import_excel",
        actor_email=(payload.get("actorEmail") or "").lower() or None,
        actor_role=actor_role,
        reference=record.doc_no or str(record.id),
        description="Imported Part 3.2 from Excel (JNHK filled)",
    )
    return jsonify({"message": "imported", "item": record.to_dict()}), 200


@internal_change_bp.route("/<int:request_id>/followups", methods=["GET"])
def list_followups(request_id: int):
    record = InternalChangeRequest.query.get(request_id)
    if not record:
        return jsonify({"message": "not_found"}), 404
    return jsonify({"items": [followup.to_dict() for followup in record.followups]}), 200


@internal_change_bp.route("/<int:request_id>/followups", methods=["POST"])
def create_followup(request_id: int):
    record = InternalChangeRequest.query.get(request_id)
    if not record:
        return jsonify({"message": "not_found"}), 404

    payload = request.get_json() or {}
    stage = payload.get("stage") or "respond"
    if stage not in FOLLOWUP_STAGES:
        stage = "respond"
    followup = InternalChangeFollowUp(
        change_request=record,
        item_type=payload.get("itemType") or "monitoring",
        description=payload.get("description"),
        responsible=payload.get("responsible"),
        due_date=payload.get("dueDate"),
        status=payload.get("status") or "pending",
        stage=stage,
        comment=payload.get("comment"),
        result=payload.get("result"),
        updated_by=payload.get("updatedBy"),
        evidence_file_name=payload.get("evidenceFileName"),
        evidence_file_path=normalize_image_data_url(
            payload.get("evidenceFilePath"),
            max_width=1600,
            max_height=1600,
        ),
        evidence_file_type=payload.get("evidenceFileType"),
    )

    db.session.add(followup)
    _normalize_followup_status(followup)
    _update_followup_status(record)
    record.updated_at = datetime.utcnow()
    db.session.commit()

    response_data = {"message": "created", "item": followup.to_dict(), "request": record.to_dict()}
    record_audit_log(
        "internal_change",
        "create_followup",
        actor_email=(payload.get("updatedByEmail") or "").lower() or None,
        actor_name=payload.get("updatedBy"),
        reference=record.doc_no,
        description="Created follow-up task",
        metadata={"followupId": followup.id, "itemType": followup.item_type},
    )
    fid = followup.id
    _run_deferred_notifications(record.id, [
        lambda rec, fid=fid: _notify_followup_assignment(
            next((f for f in (rec.followups or []) if f.id == fid), None), rec,
        ) if any(f.id == fid for f in (rec.followups or [])) else None,
    ])
    return jsonify(response_data), 201


@internal_change_bp.route("/followups/<int:followup_id>", methods=["PATCH"])
def update_followup(followup_id: int):
    followup = InternalChangeFollowUp.query.get(followup_id)
    if not followup:
        return jsonify({"message": "not_found"}), 404

    payload = request.get_json() or {}
    for key in ["itemType", "description", "responsible", "dueDate", "status", "stage", "comment", "result", "updatedBy"]:
        if key in payload:
            if key == "stage":
                value = payload.get("stage") or "respond"
                if value not in FOLLOWUP_STAGES:
                    value = "respond"
                followup.stage = value
            else:
                attr = key[0].lower() + "".join([c if c.islower() else f"_{c.lower()}" for c in key[1:]])
                setattr(followup, attr, payload.get(key))
    if "evidenceFileName" in payload:
        followup.evidence_file_name = payload.get("evidenceFileName")
    if "evidenceFilePath" in payload:
        followup.evidence_file_path = normalize_image_data_url(
            payload.get("evidenceFilePath"),
            max_width=1600,
            max_height=1600,
        )
    if "evidenceFileType" in payload:
        followup.evidence_file_type = payload.get("evidenceFileType")
    followup.updated_at = datetime.utcnow()
    _normalize_followup_status(followup)

    record = followup.change_request
    _update_followup_status(record)
    record.updated_at = datetime.utcnow()
    db.session.commit()
    record_audit_log(
        "internal_change",
        "update_followup",
        actor_email=(payload.get("updatedByEmail") or "").lower() or None,
        actor_name=payload.get("updatedBy"),
        reference=record.doc_no,
        description="Updated follow-up task",
        metadata={"followupId": followup.id, "status": followup.status},
    )
    return jsonify({"message": "updated", "item": followup.to_dict(), "request": record.to_dict()}), 200


@internal_change_bp.route("/<int:request_id>/visibility", methods=["POST"])
def set_visibility(request_id: int):
    record = InternalChangeRequest.query.get(request_id)
    if not record:
        return jsonify({"message": "not_found"}), 404

    payload = request.get_json() or {}
    hidden = _coerce_bool(payload.get("hidden"))
    reason = payload.get("reason")
    actor_email = (payload.get("actorEmail") or "").strip() or None
    actor_name = payload.get("actorName")

    record.is_hidden = hidden
    record.hidden_reason = reason
    record.hidden_by = actor_email or actor_name
    record.hidden_at = datetime.utcnow()
    record.updated_at = datetime.utcnow()
    db.session.commit()
    record_audit_log(
        "internal_change",
        "set_visibility",
        actor_email=actor_email,
        actor_name=actor_name,
        reference=record.doc_no,
        description="Updated visibility for internal change request",
        metadata={"hidden": hidden, "reason": reason},
    )
    return jsonify({"message": "updated", "item": record.to_dict()}), 200


@internal_change_bp.route("/<int:request_id>/remind", methods=["POST"])
def remind_pending_step(request_id: int):
    record = InternalChangeRequest.query.get(request_id)
    if not record:
        return jsonify({"message": "not_found"}), 404

    record.updated_at = datetime.utcnow()
    db.session.commit()
    record_audit_log(
        "internal_change",
        "force_reminder",
        reference=record.doc_no,
        description="Admin sent manual reminder for pending approval",
    )
    _run_deferred_notifications(record.id, [
        lambda rec: _notify_pending_step(rec, force=True),
    ])
    return jsonify({"message": "reminded"}), 200


@internal_change_bp.route("/<int:request_id>/audit-logs", methods=["GET"])
def get_request_audit_logs(request_id: int):
    record = InternalChangeRequest.query.get(request_id)
    if not record:
        return jsonify({"message": "not_found"}), 404

    reference = record.doc_no or str(record.id)
    logs = (
        AuditLog.query.filter(
            AuditLog.module == "internal_change",
            AuditLog.reference == reference,
        )
        .order_by(AuditLog.created_at.desc())
        .limit(100)
        .all()
    )
    return jsonify({"items": [log.to_dict() for log in logs]}), 200


@internal_change_bp.route("/notifications/digest", methods=["POST"])
def send_weekly_digest():
    try:
        days = max(int(request.args.get("days", 7)), 1)
    except ValueError:
        days = 7
    since = datetime.utcnow() - timedelta(days=days)

    pending_approvals = (
        InternalChangeApproval.query.join(InternalChangeRequest)
        .filter(InternalChangeRequest.is_hidden.is_(False))
        .filter(InternalChangeApproval.status.in_(["pending", "hold"]))
        .all()
    )
    approval_digest: dict[str, list[str]] = defaultdict(list)
    for approval in pending_approvals:
        email = (approval.assignee_email or "").strip().lower()
        if not email:
            continue
        doc = approval.change_request.doc_no or f"ID {approval.change_request.id}"
        approval_digest[email].append(f"{doc} • {approval.step_label}")

    followup_items = (
        InternalChangeFollowUp.query.join(InternalChangeRequest)
        .filter(InternalChangeFollowUp.status.in_(["pending", "overdue"]))
        .all()
    )
    followup_digest: dict[str, list[str]] = defaultdict(list)
    for item in followup_items:
        email = (item.responsible or "").strip().lower()
        if not email:
            continue
        doc = item.change_request.doc_no or f"ID {item.change_request.id}"
        followup_digest[email].append(f"{doc} • {item.item_type} ({item.status})")

    created_notifications = 0
    for email, entries in approval_digest.items():
        _queue_notification(
            email,
            "[ICR] สรุปงานอนุมัติค้าง",
            f"มีคำขอรออนุมัติ {len(entries)} รายการ:\n- " + "\n- ".join(entries),
        )
        created_notifications += 1
    for email, entries in followup_digest.items():
        _queue_notification(
            email,
            "[ICR] สรุปงานติดตามผลค้าง",
            f"มี Follow-up {len(entries)} รายการ:\n- " + "\n- ".join(entries),
        )
        created_notifications += 1

    # digest สำหรับ admin เกี่ยวกับ hide/unhide
    visibility_logs = (
        AuditLog.query.filter(
            AuditLog.module == "internal_change",
            AuditLog.action == "set_visibility",
            AuditLog.created_at >= since,
        )
        .order_by(AuditLog.created_at.desc())
        .limit(100)
        .all()
    )
    if visibility_logs:
        admin_emails = [user.email for user in User.query.filter(func.lower(User.role) == "admin").all() if user.email]
        summary_lines = []
        for log in visibility_logs:
            reason = ""
            try:
                payload = json.loads(log.extra_data) if log.extra_data else {}
                if isinstance(payload, dict):
                    reason = "Hidden" if payload.get("hidden") else "Visible"
                    if payload.get("reason"):
                        reason += f" ({payload.get('reason')})"
            except Exception:
                reason = log.extra_data or ""
            summary_lines.append(
                f"{log.created_at.strftime('%Y-%m-%d %H:%M') if log.created_at else '-'} • {log.reference} • {reason} • {log.actor_email or log.actor_name or ''}"
            )
        for email in admin_emails:
            _queue_notification(
                email,
                "[ICR] Hide/Unhide log summary",
                "บันทึกการซ่อน/แสดงในช่วงที่ผ่านมา:\n" + "\n".join(summary_lines),
            )
            created_notifications += 1

    db.session.commit()

    return jsonify(
        {
            "message": "digest_created",
            "notifications": created_notifications,
            "approvals": {k: len(v) for k, v in approval_digest.items()},
            "followups": {k: len(v) for k, v in followup_digest.items()},
            "visibilityLogs": len(visibility_logs),
        }
    ), 200


@internal_change_bp.route("/summary", methods=["GET"])
def summarize_requests():
    include_hidden = _coerce_bool(request.args.get("include_hidden"))
    query = InternalChangeRequest.query
    if not include_hidden:
        query = query.filter(InternalChangeRequest.is_hidden.is_(False))

    total = query.count()
    status_rows = (
        query.with_entities(InternalChangeRequest.status, func.count(InternalChangeRequest.id))
        .group_by(InternalChangeRequest.status)
        .all()
    )
    step_rows = (
        query.with_entities(InternalChangeRequest.current_step, func.count(InternalChangeRequest.id))
        .group_by(InternalChangeRequest.current_step)
        .all()
    )

    followup_query = InternalChangeFollowUp.query.join(InternalChangeRequest)
    if not include_hidden:
        followup_query = followup_query.filter(InternalChangeRequest.is_hidden.is_(False))
    pending_followups = followup_query.filter(InternalChangeFollowUp.status == "pending").count()
    overdue_followups = followup_query.filter(InternalChangeFollowUp.status == "overdue").count()
    monitoring_overdue = (
        followup_query.filter(
            InternalChangeFollowUp.item_type == "monitoring",
            InternalChangeFollowUp.status == "overdue",
        ).count()
    )

    rank_rows = (
        query.with_entities(InternalChangeRequest.control_rank, func.count(InternalChangeRequest.id))
        .group_by(InternalChangeRequest.control_rank)
        .all()
    )
    exec_pending = (
        query.filter(
            func.lower(InternalChangeRequest.control_rank).in_({"a", "b"}),
            or_(InternalChangeRequest.exec_review_status.is_(None), InternalChangeRequest.exec_review_status == ""),
        ).count()
    )
    jnhk_needed = query.filter(func.lower(InternalChangeRequest.jnhk_approval) == "need").count()
    jnhk_pending = (
        query.filter(
            func.lower(InternalChangeRequest.jnhk_approval) == "need",
            or_(InternalChangeRequest.jnhk_result.is_(None), InternalChangeRequest.jnhk_result == ""),
        ).count()
    )
    customer_pending = (
        query.filter(
            InternalChangeRequest.customer_approval_required.is_(True),
            or_(
                InternalChangeRequest.customer_approval_status.is_(None),
                InternalChangeRequest.customer_approval_status == "",
                InternalChangeRequest.customer_approval_status == "pending",
            ),
        ).count()
    )
    monitor_required = query.filter(InternalChangeRequest.monitor_required.is_(True)).count()

    return jsonify(
        {
            "total": total,
            "statusCounts": {row[0] or "unknown": row[1] for row in status_rows},
            "stepCounts": {row[0] or "unknown": row[1] for row in step_rows},
            "pendingFollowups": pending_followups,
            "overdueFollowups": overdue_followups,
            "branchStats": {
                "controlRankCounts": {row[0] or "not_set": row[1] for row in rank_rows},
                "execPending": exec_pending,
                "jnhkRequired": jnhk_needed,
                "jnhkPending": jnhk_pending,
                "customerPending": customer_pending,
                "monitorRequired": monitor_required,
                "monitorOverdue": monitoring_overdue,
            },
            "generatedAt": datetime.utcnow().isoformat(),
        }
    ), 200


@internal_change_bp.route("/steps", methods=["GET"])
def list_step_definitions():
    steps = []
    for step in APPROVAL_FLOW:
        if step.get("step_key") == "customer_approval":
            continue
        steps.append(
            {
                "stepKey": step.get("step_key"),
                "label": step.get("label"),
                "role": step.get("role"),
                "optional": step.get("optional", False),
                "requiresControlRank": step.get("requires_control_rank"),
                "requiresField": step.get("requires_field"),
            }
        )
    return jsonify({"steps": steps}), 200


@internal_change_bp.route("/export", methods=["GET"])
def export_requests():
    include_hidden = _coerce_bool(request.args.get("include_hidden"))
    format_type = (request.args.get("format") or "csv").lower()

    query = InternalChangeRequest.query
    if not include_hidden:
        query = query.filter(InternalChangeRequest.is_hidden.is_(False))
    records = query.order_by(InternalChangeRequest.created_at.desc()).all()

    if format_type == "json":
        return jsonify({"items": [record.to_dict() for record in records]}), 200
    if format_type == "pdf":
        if not REPORTLAB_AVAILABLE:
            return (
                jsonify({"message": "pdf_export_unavailable", "error": "reportlab package is not installed"}),
                501,
            )
        pdf_bytes = _build_pdf_export(records)
        response = Response(pdf_bytes, mimetype="application/pdf")
        response.headers["Content-Disposition"] = "attachment; filename=internal_change_requests.pdf"
        return response

    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(
        [
            "Document No",
            "Status",
            "Current Step",
            "Requester",
            "Customer",
            "Model",
            "Issue Date",
            "Monitor Required",
            "Follow-up Status",
            "Created At",
        ]
    )
    for record in records:
        writer.writerow(
            [
                record.doc_no,
                record.status,
                record.current_step,
                record.requester_name,
                record.customer_name,
                record.model_name,
                record.issue_date,
                "Yes" if record.monitor_required else "No",
                record.followup_status or "",
                record.created_at.isoformat() if record.created_at else "",
            ]
        )

    csv_content = output.getvalue()
    output.close()

    response = Response(csv_content, mimetype="text/csv")
    response.headers["Content-Disposition"] = "attachment; filename=internal_change_requests.csv"
    return response


@internal_change_bp.route("/<int:request_id>/export", methods=["GET"])
def export_single_request(request_id: int):
    record = InternalChangeRequest.query.get(request_id)
    if not record:
        return jsonify({"message": "not_found"}), 404
    if record.status == "draft":
        return (
            jsonify({"message": "not_ready", "error": "Please submit the request before exporting."}),
            400,
        )

    pdf_bytes = generate_internal_change_pdf(record)
    filename = (record.doc_no or f"icr-{record.id}").replace("/", "-")
    response = Response(pdf_bytes, mimetype="application/pdf")
    response.headers["Content-Disposition"] = f"attachment; filename={filename}.pdf"
    return response


def _build_pdf_export(records: list[InternalChangeRequest]) -> bytes:
    if not REPORTLAB_AVAILABLE:
        raise RuntimeError("ReportLab not installed")
    buffer = io.BytesIO()
    pdf = canvas.Canvas(buffer, pagesize=A4)
    width, height = A4
    margin = 18 * mm
    line_height = 12
    y = height - margin

    def draw_kv(label: str, value: str, bold: bool = False):
        nonlocal y
        if y < margin + line_height * 4:
            pdf.showPage()
            pdf.setFont("Helvetica", 10)
            y = height - margin
        font = "Helvetica-Bold" if bold else "Helvetica"
        pdf.setFont(font, 10)
        pdf.drawString(margin, y, f"{label}: {value}")
        y -= line_height

    pdf.setFont("Helvetica-Bold", 14)
    pdf.drawString(margin, y, "Internal Change Requests Summary")
    y -= line_height * 2

    for record in records:
        draw_kv("Document", record.doc_no or f"ID {record.id}", bold=True)
        draw_kv("Status", record.status or "-")
        draw_kv("Current Step", record.current_step or "-")
        draw_kv("Requester", record.requester_name or "-")
        draw_kv("Customer", record.customer_name or "-")
        draw_kv("Model", record.model_name or "-")
        draw_kv("Issue Date", record.issue_date or "-")
        draw_kv("Monitoring Required", "Yes" if record.monitor_required else "No")
        draw_kv("Follow-up Status", record.followup_status or "-")
        draw_kv("Reason of Change", (record.reason_of_change or "-")[:150])
        if record.related_documents:
            doc_names = ", ".join(doc.document_name or "" for doc in record.related_documents[:3])
            draw_kv("Related Docs", doc_names or "-")
        if record.followups:
            followup_summary = ", ".join(
                f"{followup.item_type}:{followup.status}"
                for followup in record.followups[:3]
            )
            draw_kv("Follow-ups", followup_summary or "-")
        y -= line_height  # extra spacer

    pdf.showPage()
    pdf.save()
    buffer.seek(0)
    return buffer.read()


@internal_change_bp.route("/followups", methods=["GET"])
def query_followups():
    responsible = (request.args.get("responsible") or "").strip().lower()
    status = (request.args.get("status") or "").strip().lower()
    include_hidden = _coerce_bool(request.args.get("include_hidden"))

    query = InternalChangeFollowUp.query.join(InternalChangeRequest)
    if responsible:
        query = query.filter(func.lower(InternalChangeFollowUp.responsible) == responsible)
    if status:
        query = query.filter(func.lower(InternalChangeFollowUp.status) == status)
    if not include_hidden:
        query = query.filter(InternalChangeRequest.is_hidden.is_(False))

    followups = query.order_by(InternalChangeFollowUp.due_date, InternalChangeFollowUp.created_at).all()
    dirty_requests: set[int] = set()
    for followup in followups:
        previous = followup.status
        _normalize_followup_status(followup)
        if followup.status != previous:
            dirty_requests.add(followup.change_request_id)
    for request_id in dirty_requests:
        req = InternalChangeRequest.query.get(request_id)
        if req:
            _update_followup_status(req)
            req.updated_at = datetime.utcnow()
    if dirty_requests:
        db.session.commit()

    items = []
    for followup in followups:
        req = followup.change_request
        items.append(
            {
                "followup": followup.to_dict(),
                "changeRequest": {
                    "id": req.id,
                    "docNo": req.doc_no,
                    "status": req.status,
                    "currentStep": req.current_step,
                    "requesterName": req.requester_name,
                    "customerName": req.customer_name,
                },
            }
        )

    return jsonify({"items": items}), 200


@internal_change_bp.route("/tasks", methods=["GET"])
def list_tasks():
    role = (request.args.get("role") or "").strip().lower()
    email = (request.args.get("email") or "").strip().lower()
    phase = (request.args.get("phase") or "").strip().lower()
    phase_status = (request.args.get("phase_status") or "").strip().lower()
    effective_roles = _derived_internal_change_roles_for_email(email, fallback_role=role)
    matching_roles = _expand_internal_change_roles(effective_roles)

    query = (
        InternalChangeApproval.query.join(InternalChangeRequest)
        .filter(InternalChangeApproval.status.in_(["pending", "hold"]))
    )
    query = query.filter(InternalChangeRequest.is_hidden.is_(False))
    if phase:
        query = query.filter(func.lower(InternalChangeRequest.phase) == phase)
    if phase_status:
        query = query.filter(func.lower(InternalChangeRequest.phase_status) == phase_status)
    if email:
        # If email is provided, show tasks assigned to this email even when role differs
        # (some users are assigned as "chief/manager" via workflow but their User.role may be "requester").
        if effective_roles:
            query = query.filter(
                or_(
                    func.lower(InternalChangeApproval.assignee_email) == email,
                    and_(
                        InternalChangeApproval.assignee_email.is_(None),
                        func.lower(InternalChangeApproval.assignee_role).in_(sorted(matching_roles)),
                    ),
                )
            )
        else:
            query = query.filter(func.lower(InternalChangeApproval.assignee_email) == email)
    elif effective_roles:
        query = query.filter(func.lower(InternalChangeApproval.assignee_role).in_(sorted(matching_roles)))
    elif role:
        query = query.filter(func.lower(InternalChangeApproval.assignee_role) == role)

    approvals = query.order_by(InternalChangeApproval.order_index).all()

    items = []
    for approval in approvals:
        req = approval.change_request
        allowed_steps = _allowed_steps_for_record(req)
        if allowed_steps and approval.step_key not in allowed_steps:
            continue
        items.append(
            {
                "approval": {
                    **approval.to_dict(),
                    "stepLabel": APPROVAL_STEP_LABELS.get(approval.step_key, approval.step_label or approval.step_key),
                },
                "changeRequest": {
                    "id": req.id,
                    "docNo": req.doc_no,
                    "requesterName": req.requester_name,
                    "customerName": req.customer_name,
                    "modelName": req.model_name,
                    "issueDate": req.issue_date,
                    "status": req.status,
                    "currentStep": req.current_step,
                    "phase": req.phase,
                    "phaseStatus": req.phase_status,
                    "phaseStep": req.phase_step,
                },
            }
        )

    return jsonify({"items": items}), 200


@internal_change_bp.route("/approvals/<int:approval_id>/receive", methods=["POST"])
def receive_approval(approval_id: int):
    approval = InternalChangeApproval.query.get(approval_id)
    if not approval:
        return jsonify({"message": "not_found"}), 404
    if approval.step_key != "cqe_review":
        return jsonify({"message": "invalid_step"}), 400
    if approval.status not in ("pending", "hold"):
        return jsonify({"message": "already_processed"}), 400
    if (approval.assignee_email or "").strip():
        return jsonify({"message": "already_assigned"}), 400

    payload = request.get_json() or {}
    actor_email = (payload.get("actorEmail") or "").strip()
    actor_role = (payload.get("actorRole") or "").strip().lower()
    if not actor_email or "@" not in actor_email:
        return jsonify({"message": "invalid_actor"}), 400

    approval.assignee_email = actor_email
    # keep assignee_role as-is (cqe)
    approval.acted_at = datetime.utcnow()
    approval.comment = (payload.get("comment") or "").strip() or approval.comment
    approval.decision = "receive"

    record = approval.change_request
    record.updated_at = datetime.utcnow()
    db.session.commit()

    record_audit_log(
        "internal_change",
        "approval_receive",
        actor_email=actor_email.lower(),
        actor_role=actor_role,
        reference=record.doc_no,
        description="CQE/DEV staff received task",
        metadata={"approvalId": approval.id, "stepKey": approval.step_key},
    )

    return jsonify({"message": "received", "item": record.to_dict()}), 200


@internal_change_bp.route("/approvals/<int:approval_id>/decision", methods=["POST"])
def decide_approval(approval_id: int):
    approval = InternalChangeApproval.query.get(approval_id)
    if not approval:
        return jsonify({"message": "not_found"}), 404

    if approval.status not in ("pending", "hold"):
        return jsonify({"message": "already_processed"}), 400

    payload = request.get_json() or {}
    decision = (payload.get("decision") or "").strip().lower()
    comment = payload.get("comment")
    actor_email = (payload.get("actorEmail") or "").strip()
    actor_role = (payload.get("actorRole") or "").strip().lower()
    acknowledge_only_step = approval.step_key in ACKNOWLEDGE_ONLY_APPROVAL_STEP_KEYS

    if acknowledge_only_step and decision == "approve":
        decision = "acknowledge"

    valid_decisions = {"approve", "reject", "hold"}
    if acknowledge_only_step:
        valid_decisions.add("acknowledge")

    if decision not in valid_decisions:
        return jsonify({"message": "invalid_decision"}), 400

    if acknowledge_only_step and decision != "acknowledge":
        return (
            jsonify(
                {
                    "message": "forbidden",
                    "error": "Only acknowledge is allowed for this step.",
                }
            ),
            403,
        )

    record = approval.change_request
    if decision == "reject" and approval.step_key in NON_REJECTABLE_APPROVAL_STEP_KEYS:
        return (
            jsonify(
                {
                    "message": "forbidden",
                    "error": "Reject is not allowed for this step. Please use Hold to request updates or ask the requester to cancel.",
                }
            ),
            403,
        )

    # If CQE/DEV Chief or Manager requests changes, send the flow back to CQE/DEV staff.
    # In Part 3.1 this reruns the review loop; in Part 4 it reruns the closure CQE review loop.
    if decision == "hold" and approval.step_key in {"cqe_chief_review", "cqe_manager_review"}:
        reason = (comment or "").strip() or "Please review and revise the result."
        reset_steps = CLOSURE_CQE_STEPS if (record.phase or "").strip().lower() == "closure" else REVIEW_STEPS
        reset_step = _prepare_phase_loop(record, reset_steps)
        if reset_step != "cqe_review":
            return jsonify({"message": "invalid_state", "error": "CQE review step not found."}), 400

        cqe_step = next((a for a in (record.approvals or []) if a.step_key == "cqe_review"), None)
        if cqe_step:
            cqe_step.comment = reason

        record.pending_reason = reason
        record.current_step = "cqe_review"
        record.status = "in_review"
        _set_phase_state(record, phase_status="pending", phase_step="cqe_review")
        record.updated_at = datetime.utcnow()
        db.session.commit()

        response_data = record.to_dict()
        record_audit_log(
            "internal_change",
            "approval_decision",
            actor_email=actor_email or None,
            actor_role=actor_role,
            reference=record.doc_no,
            description="Approval decision: hold (send back to CQE/DEV staff)",
            metadata={"approvalId": approval.id, "status": record.status},
        )
        _run_deferred_notifications(record.id, [
            lambda rec: _notify_state_change(
                rec,
                "approval_hold",
                extra={
                    "step": "CQE/DEV staff review",
                    "stepKey": "cqe_review",
                    "notifyCqeStaff": True,
                },
            ),
        ])
        return jsonify({"message": "updated", "item": response_data}), 200

    # Part 3.1: FGM/VP reject cancels the request (per document)
    if decision == "reject" and approval.step_key in {"exec_fgm_review", "exec_vp_review"}:
        reason = (comment or "").strip() or "Cancelled by executive approver."
        approval.status = "rejected"
        approval.decision = "reject"
        approval.comment = reason
        approval.acted_at = datetime.utcnow()
        if actor_email:
            approval.assignee_email = actor_email
        if actor_role:
            approval.assignee_role = actor_role

        record.cancel_reason = reason
        record.status = "cancelled"
        record.current_step = "cancelled"
        _set_phase_state(record, phase="cancelled", phase_status="cancelled", phase_step="cancelled")
        record.updated_at = datetime.utcnow()
        db.session.commit()

        response_data = record.to_dict()
        record_audit_log(
            "internal_change",
            "approval_decision",
            actor_email=actor_email or None,
            actor_role=actor_role,
            reference=record.doc_no,
            description="Approval decision: reject (cancelled by executive approver)",
            metadata={"approvalId": approval.id, "status": record.status},
        )
        _run_deferred_notifications(record.id, [
            lambda rec, r=reason: _notify_state_change(rec, "cancelled", extra={"reason": r}),
        ])
        return jsonify({"message": "updated", "item": response_data}), 200

    resolved_actor_role = actor_role or _resolve_actor_role(payload, record)
    if resolved_actor_role and resolved_actor_role != "admin":
        expected_role = _normalize_role(approval.assignee_role)
        if expected_role and not _internal_change_role_matches(expected_role, {resolved_actor_role}):
            return jsonify({"message": "forbidden", "error": "Role is not allowed for this approval step."}), 403
    if approval.assignee_email:
        actor_email_norm = (actor_email or "").strip().lower()
        if actor_email_norm != (approval.assignee_email or "").strip().lower():
            return jsonify({"message": "forbidden", "error": "This approval is assigned to another user email."}), 403
    allowed_steps = _allowed_steps_for_record(record)
    if allowed_steps and approval.step_key not in allowed_steps:
        return jsonify({"message": "invalid_phase_step", "error": "This approval step is not active for current phase."}), 400

    if "part3SignoffMatrix" in payload and approval.step_key in PART3_SIGNOFF_MATRIX_EDITABLE_FIELDS_BY_STEP:
        current_part3_signoff_matrix = _load_json_field(record.part3_signoff_matrix, {})
        if not isinstance(current_part3_signoff_matrix, dict):
            current_part3_signoff_matrix = {}
        filtered_part3 = _filter_part3_signoff_for_step(
            approval.step_key,
            payload.get("part3SignoffMatrix"),
        )
        if filtered_part3:
            merged_part3 = copy.deepcopy(current_part3_signoff_matrix)
            for group_key, group_payload in filtered_part3.items():
                current_group = merged_part3.get(group_key)
                if not isinstance(current_group, dict):
                    current_group = {}
                current_group.update(group_payload)
                merged_part3[group_key] = current_group
            record.part3_signoff_matrix = _dump_json(merged_part3)

    if "part4ClosureSignoff" in payload and approval.step_key in PART4_SIGNOFF_EDITABLE_FIELDS_BY_STEP:
        current_part4_closure_signoff = _load_json_field(record.part4_closure_signoff, {})
        if not isinstance(current_part4_closure_signoff, dict):
            current_part4_closure_signoff = {}
        filtered_part4 = _filter_part4_signoff_for_step(
            approval.step_key,
            payload.get("part4ClosureSignoff"),
        )
        if filtered_part4:
            merged_part4 = copy.deepcopy(current_part4_closure_signoff)
            for group_key, group_payload in filtered_part4.items():
                current_group = merged_part4.get(group_key)
                if not isinstance(current_group, dict):
                    current_group = {}
                current_group.update(group_payload)
                merged_part4[group_key] = current_group
            record.part4_closure_signoff = _dump_json(merged_part4)

    if approval.step_key == "jnhk_liaison":
        if "part32RequestFromRequester" in payload:
            record.part32_request_from_requester = payload.get("part32RequestFromRequester")
        if "part32GpcnApprovedResult" in payload:
            record.part32_gpcn_approved_result = payload.get("part32GpcnApprovedResult")
        if "part32JnhkRemark" in payload:
            record.part32_jnhk_remark = payload.get("part32JnhkRemark")
        if "part32JnhkInformDate" in payload or "part32InformToJnhkDate" in payload:
            effective_part32_date = _effective_part32_jnhk_inform_date(payload)
            record.part32_jnhk_inform_date = effective_part32_date
            record.part32_inform_to_jnhk_date = effective_part32_date

    if approval.step_key in SUBMIT_ONLY_APPROVAL_STEP_KEYS and decision != "approve":
        return jsonify({"message": "forbidden", "error": "This step supports Submit only."}), 403

    is_approved_decision = decision in {"approve", "acknowledge"}
    if is_approved_decision:
        if approval.step_key == "jnhk_liaison":
            missing_part32_fields = _validate_part32_required_fields(record)
            if missing_part32_fields:
                return (
                    jsonify(
                        {
                            "message": "missing_part32_fields",
                            "error": "Missing required Part 3.2 fields.",
                            "missing": missing_part32_fields,
                        }
                    ),
                    400,
                )
        required_next = _required_explicit_next_assignee(record, approval.step_key)
        if required_next:
            next_step_key, next_label = required_next
            phase_label = "Part 4" if (record.phase or "").strip().lower() == "closure" else "Part 3.1"
            return (
                jsonify(
                    {
                        "message": "next_assignee_required",
                        "error": f"Please select {next_label} in {phase_label} before approving this step.",
                        "nextStepKey": next_step_key,
                    }
                ),
                400,
            )

    approval.status = "approved" if is_approved_decision else ("rejected" if decision == "reject" else "hold")
    approval.decision = decision
    approval.comment = comment
    approval.acted_at = datetime.utcnow()
    if actor_email:
        approval.assignee_email = actor_email
    if actor_role:
        approval.assignee_role = actor_role
    if is_approved_decision and approval.step_key == "qa_closeout":
        incomplete = [
            item for item in (record.followups or [])
            if (item.status or "").strip().lower() != "completed"
        ]
        if incomplete:
            return (
                jsonify(
                    {
                        "message": "followups_incomplete",
                        "error": "Follow-up items must be completed before QA close-out.",
                    }
                ),
                400,
            )

    step_label = approval.step_label or approval.step_key
    step_key = approval.step_key
    entered_requester_review_routing = False

    if decision == "hold":
        record.pending_reason = comment or record.pending_reason
        _set_phase_state(record, phase_status="pending", phase_step=step_key)
        record.updated_at = datetime.utcnow()
        db.session.commit()

        response_data = record.to_dict()
        record_audit_log(
            "internal_change",
            "approval_decision",
            actor_email=actor_email or None,
            actor_role=actor_role,
            reference=record.doc_no,
            description="Approval decision: hold (request more information)",
            metadata={"approvalId": approval.id, "status": record.status},
        )
        _run_deferred_notifications(record.id, [
            lambda rec, sl=step_label, sk=step_key: _notify_state_change(
                rec, "approval_hold", extra={"step": sl, "stepKey": sk},
            ),
        ])
        return jsonify({"message": "updated", "item": response_data}), 200

    if is_approved_decision:
        if approval.step_key == "exec_vp_review" and (record.phase or "").lower() == "review":
            entered_requester_review_routing = True
            record.pending_reason = None
            _set_phase_state(record, phase="review", phase_status="pending", phase_step="requester_review_routing")
            record.current_step = "requester_review_routing"
            record.status = "in_review"
        else:
            phase_complete = _advance_within_phase(record)
            if phase_complete:
                if (record.phase or "").lower() == "request":
                    _set_phase_state(record, phase_status="approved", phase_step="request_complete")
                    record.current_step = "request_complete"
                    record.status = "submitted"
                elif (record.phase or "").lower() == "implement":
                    pending_step = _prepare_phase_loop(record, REVIEW_STEPS)
                    _set_phase_state(record, phase="review", phase_status="in_progress", phase_step=pending_step or "review_ready")
                    record.current_step = pending_step or "review_ready"
                    record.status = "in_review"
                elif (record.phase or "").lower() == "review":
                    _set_phase_state(record, phase_status="approved", phase_step="review_complete")
                    record.current_step = "review_complete"
                    record.status = "in_review"
                elif (record.phase or "").lower() == "closure":
                    _set_phase_state(record, phase="completed", phase_status="approved", phase_step="completed")
                    record.current_step = "completed"
                    record.status = "completed"
    elif decision == "reject":
        _set_phase_state(record, phase_status="rejected", phase_step=step_key)
        record.pending_reason = None
        record.status = "rejected"
        record.current_step = "rejected"

    record.updated_at = datetime.utcnow()
    db.session.commit()

    response_data = record.to_dict()
    record_audit_log(
        "internal_change",
        "approval_decision",
        actor_email=actor_email or None,
        actor_role=actor_role,
        reference=record.doc_no,
        description=f"Approval decision: {decision}",
        metadata={"approvalId": approval.id, "status": record.status},
    )

    notification_event = "approval_acknowledge" if decision == "acknowledge" else f"approval_{decision}"
    deferred_notifications = [
        lambda rec: _notify_pending_step(rec),
        lambda rec, event=notification_event, sl=step_label, sk=step_key: _notify_state_change(
            rec, event, extra={"step": sl, "stepKey": sk},
        ),
    ]
    if entered_requester_review_routing:
        deferred_notifications.append(
            lambda rec: _notify_state_change(
                rec,
                "review_routing_requested",
                extra={"step": "Requester review routing / notification", "stepKey": "requester_review_routing"},
            )
        )
    if is_approved_decision and (record.status or "").strip().lower() == "completed":
        deferred_notifications.append(
            lambda rec: _notify_state_change(rec, "completed", extra={"step": rec.current_step or "completed"})
        )
    _run_deferred_notifications(record.id, deferred_notifications)

    return jsonify({"message": "updated", "item": response_data}), 200
FOLLOWUP_STAGES = [
    "respond",
    "qa_review",
    "cqe_chief_review",
    "cqe_manager_review",
    "completed",
]
