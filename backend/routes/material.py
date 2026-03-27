from collections import defaultdict
from datetime import datetime
import re
from typing import Dict, List

import jwt
from flask import Blueprint, current_app, jsonify, request
from sqlalchemy import func

from extensions import db
from models import (
    MaterialFlowAction,
    MaterialFlowDocument,
    MaterialRequest,
    MaterialReturn,
    MaterialTransfer,
    Notification,
    User,
)
from modules.material import MaterialFlowService, MaterialServiceError
from observability import report_health_status
from utils.audit import record_audit_log

material_bp = Blueprint("material", __name__)
material_service = MaterialFlowService()


@material_bp.errorhandler(MaterialServiceError)
def handle_material_service_error(error: MaterialServiceError):
    current_app.logger.error("Material flow service error: %s", error)
    return jsonify({"status": "error", "message": str(error)}), 500


# Keep only non-TP progress actions. Line-item return/transfer is handled by dedicated endpoints.
PROGRESS_DEFINITIONS = {
    "store_accept": {
        "status": "store_preparing",
        "current_step": "store_preparing",
        "store_status": "preparing",
    },
    "store_issue": {
        "status": "store_issued",
        "current_step": "using",
        "store_status": "issued",
    },
    "store_return_done": {
        "status": "returned",
        "current_step": "store_received_return",
        "store_status": "received",
        "set_completed_at": True,
    },
    "store_transfer_done": {
        "status": "returned",
        "current_step": "store_received_transfer",
        "store_status": "received",
        "set_completed_at": True,
    },
}

TERMINAL_DOCUMENT_STATUSES = {"returned", "depleted", "completed"}
SECTION_OPTIONS = {"MFG2", "MFG1", "ENG1", "ENG2", "QA", "QE", "DEV", "MCA", "POS", "ADM", "SHE"}
WITHDRAW_REASON_OPTIONS = {"Prototype", "Setup", "PM", "Trial & Test", "SQE Incoming", "Other"}
MATERIAL_PART_NAME_OPTIONS = {
    "Baseplate",
    "Flexure",
    "Loadbeam",
    "Hinge",
    "Shim",
    "Damper",
    "Preload Damper",
    "Milli-PZT",
    "Micro-PZT",
    "PZT",
}
REMARK_OPTIONS = {"New request", "Transfer"}
MODEL_OPTIONS = {
    "Irish 20.x",
    "Pine 5.2.x",
    "Pine 5.5.x",
    "Trident 3.x",
    "Trident 4.2.x",
    "Ranseur 1.x",
    "Kagra-L",
    "Trident 6.3.x",
    "Lithium",
}
TRANSFER_KIND_MASS = "Transfer to Mass production"
TRANSFER_KIND_SETUP = "Transfer to setup"
TRANSFER_KIND_OPTIONS = {TRANSFER_KIND_MASS, TRANSFER_KIND_SETUP}
MATERIAL_BUDGET_OPTIONS = {"001", "002"}


def _find_document(payload: dict):
    return material_service.find_document(payload)


def _create_notifications(document, roles, message, extra_emails=None):
    material_service.notify(document, roles, message, extra_emails)


def _to_float(value, default: float = 0.0) -> float:
    try:
        if value is None or value == "":
            return default
        return float(value)
    except (TypeError, ValueError):
        return default


def _as_utc_iso(value: datetime | None) -> str | None:
    if not value:
        return None
    # DB stores naive UTC; expose explicit UTC marker for correct client timezone conversion.
    return f"{value.isoformat()}Z"


def _status_label(status: str | None) -> str:
    normalized = (status or "").strip().lower()
    if normalized in {"requested", "store_preparing"}:
        return "Pending"
    if normalized in {"store_issued"}:
        return "Using"
    if normalized in {"depleted"}:
        return "Depleted"
    if normalized in {"returned", "completed"}:
        return "Returned"
    if normalized in {"return_flow", "transfer_flow"}:
        return "Pending Return"
    return status or "-"


def _default_budget_from_withdraw_reason(reason: str | None) -> str | None:
    normalized = (reason or "").strip()
    if not normalized:
        return None
    return "001" if normalized.lower() == "prototype" else "002"


def _validate_choice(value: str | None, allowed: set[str], field_name: str) -> str | None:
    normalized = (value or "").strip()
    if not normalized:
        return None
    if normalized not in allowed:
        raise ValueError(f"Invalid {field_name}: {normalized}")
    return normalized


def _normalize_role(value: str | None) -> str:
    return str(value or "").strip().lower().replace(" ", "_")


def _get_request_user() -> User | None:
    auth_header = request.headers.get("Authorization", "").strip()
    if not auth_header.startswith("Bearer "):
        return None

    token = auth_header.split("Bearer ", 1)[1].strip()
    if not token:
        return None

    try:
        decoded = jwt.decode(token, current_app.config["SECRET_KEY"], algorithms=["HS256"])
    except (jwt.ExpiredSignatureError, jwt.InvalidTokenError):
        return None

    user_id = decoded.get("sub") or decoded.get("user_id")
    if not user_id:
        return None
    return User.query.get(user_id)


def _resolve_admin_actor(payload: dict) -> tuple[dict | None, tuple | None]:
    current_user = _get_request_user()
    actor_role = _normalize_role(
        getattr(current_user, "role", None) or payload.get("actorRole") or payload.get("actionRole")
    )
    if actor_role != "admin":
        return None, (jsonify({"message": "forbidden", "error": "Admin only"}), 403)

    actor_name = (
        getattr(current_user, "name", None)
        or payload.get("actorName")
        or payload.get("actionBy")
        or payload.get("actor_name")
    )
    actor_email = (
        getattr(current_user, "email", None)
        or payload.get("actorEmail")
        or payload.get("actionEmail")
        or payload.get("actor_email")
    )
    return (
        {
            "role": actor_role,
            "name": actor_name,
            "email": actor_email.lower() if isinstance(actor_email, str) else actor_email,
        },
        None,
    )


def _normalize_request_items(payload: dict) -> List[dict]:
    items = payload.get("items")
    if isinstance(items, list) and items:
        normalized = []
        for index, item in enumerate(items, start=1):
            if not isinstance(item, dict):
                continue
            qty = _to_float(item.get("qty"))
            material = (item.get("material") or item.get("partName") or "").strip()
            part_no = (item.get("partNo") or item.get("partNumber") or "").strip()
            if not material or not part_no or qty <= 0:
                continue
            normalized.append(
                {
                    "itemNo": index,
                    "material": material,
                    "partNo": part_no,
                    "qty": qty,
                    "lotNo": item.get("lotNo") or item.get("lotNumber"),
                    "inputQty": _to_float(item.get("inputQty"), default=0.0) or None,
                    "budgetNo": item.get("budgetNo"),
                    "lineNo": item.get("lineNo"),
                    "section": item.get("section"),
                    "remark": item.get("remark"),
                }
            )
        return normalized

    # Backward compatibility for legacy single-row payload.
    qty = _to_float(payload.get("qty"))
    material = (payload.get("material") or payload.get("partName") or "").strip()
    part_no = (payload.get("partNo") or payload.get("partNumber") or "").strip()
    if material and part_no and qty > 0:
        return [
            {
                "itemNo": 1,
                "material": material,
                "partNo": part_no,
                "qty": qty,
                "lotNo": payload.get("lotNo") or payload.get("lotNumber"),
                "inputQty": _to_float(payload.get("inputQty"), default=0.0) or None,
                "budgetNo": payload.get("budgetNo"),
                "lineNo": payload.get("lineNo"),
                "section": payload.get("section"),
                "remark": payload.get("remark"),
            }
        ]
    return []


def _build_item_summaries(document: MaterialFlowDocument) -> List[dict]:
    returned_by_request: Dict[int, float] = defaultdict(float)
    transferred_by_request: Dict[int, float] = defaultdict(float)
    depleted_by_item_ref: Dict[int, float] = defaultdict(float)
    depleted_item_refs: set[int] = set()

    for entry in document.returns:
        if entry.request_id:
            returned_by_request[entry.request_id] += _to_float(entry.qty_return)
    for entry in document.transfers:
        if entry.request_id:
            transferred_by_request[entry.request_id] += _to_float(entry.qty_transfer)
    for action in document.actions:
        normalized_action = (action.action or "").strip().lower()
        item_ref = _extract_item_ref_from_note(action.note)
        if item_ref is None:
            continue
        if normalized_action == "deplete_item":
            depleted_item_refs.add(item_ref)
            depleted_by_item_ref[item_ref] += _to_float(action.quantity)

    summaries: List[dict] = []
    doc_status = (document.status or "").strip().lower()
    for req in sorted(document.requests, key=lambda row: (row.item_no or 0, row.id or 0)):
        item_ref = req.item_no or req.id
        requested = _to_float(req.qty)
        issued = _to_float(req.input_qty, default=0.0)
        effective_qty = issued if issued > 0 else requested
        returned = returned_by_request.get(req.id, 0.0)
        transferred = transferred_by_request.get(req.id, 0.0)
        base_remaining = effective_qty
        has_deplete_action = item_ref in depleted_item_refs
        has_close_action = returned > 0 or transferred > 0
        depleted_logged = depleted_by_item_ref.get(item_ref, 0.0)
        depleted = min(depleted_logged, base_remaining)
        remaining = base_remaining
        transferable = base_remaining

        if has_deplete_action:
            depleted = max(
                depleted_logged,
                base_remaining if base_remaining > 0 else effective_qty,
            )
            remaining = 0.0
            transferable = 0.0
        elif has_close_action:
            remaining = 0.0
            transferable = 0.0

        if doc_status == "depleted":
            # No dedicated deplete table yet; deplete means "consume all remaining qty".
            depleted = base_remaining
            remaining = 0.0
            transferable = 0.0

        item_status = "requested"
        if requested <= 0:
            item_status = "invalid"
        elif doc_status == "depleted" or has_deplete_action or (depleted > 0 and remaining <= 0):
            item_status = "depleted"
        elif has_close_action:
            item_status = "closed"

        summaries.append(
            {
                "requestId": req.id,
                "itemNo": req.item_no,
                "material": req.material,
                "partNo": req.part_no,
                "lotNo": req.lot_no,
                "lineNo": req.line_no,
                "section": req.section,
                "budgetNo": req.budget_no,
                "remark": req.remark,
                "requestedQty": requested,
                "inputQty": issued if issued > 0 else None,
                "returnedQty": round(returned, 4),
                "transferredQty": round(transferred, 4),
                "depletedQty": round(depleted, 4),
                "remainingQty": round(remaining, 4),
                "availableTransferQty": round(transferable, 4),
                "status": item_status,
            }
        )

    return summaries


def _refresh_document_rollups(document: MaterialFlowDocument) -> None:
    requests = sorted(document.requests, key=lambda row: (row.item_no or 0, row.id or 0))
    if not requests:
        document.requested_qty = 0.0
        document.issued_qty = 0.0
        document.return_qty = 0.0
        document.transfer_qty = 0.0
        document.remaining_qty = 0.0
        document.updated_at = datetime.utcnow()
        return

    first_request = requests[0]
    document.material = first_request.material or document.material
    document.part_no = first_request.part_no or document.part_no
    document.budget_no = first_request.budget_no or document.budget_no
    document.line_no = first_request.line_no or document.line_no
    document.section = first_request.section or document.section
    document.remark = first_request.remark or document.remark

    item_summaries = _build_item_summaries(document)
    issued_total = sum(_to_float(req.input_qty) for req in requests)
    returned_total = sum(item["returnedQty"] for item in item_summaries)
    transferred_total = sum(item["transferredQty"] for item in item_summaries)
    depleted_total = sum(item["depletedQty"] for item in item_summaries)
    remaining_total = sum(item["remainingQty"] for item in item_summaries)
    current_status = (document.status or "").strip().lower()

    document.requested_qty = round(sum(item["requestedQty"] for item in item_summaries), 4)
    document.issued_qty = round(issued_total, 4) if issued_total > 0 else 0.0
    document.return_qty = round(returned_total, 4)
    document.transfer_qty = round(transferred_total, 4)
    document.remaining_qty = round(remaining_total, 4)

    if current_status == "depleted" and remaining_total <= 0:
        document.status = "depleted"
        document.current_step = "depleted"
        document.requester_status = "depleted"
        document.remaining_qty = 0.0
        document.completed_at = document.completed_at or datetime.utcnow()
    elif returned_total > 0 or transferred_total > 0:
        if remaining_total <= 0:
            document.status = "returned"
            if (
                current_status == "return_flow"
                and (document.current_step or "").strip().lower() == "return_initiated"
                and returned_total > 0
                and transferred_total <= 0
            ):
                document.current_step = "store_received_return"
            elif current_status == "returned" and document.current_step:
                document.current_step = document.current_step
            else:
                document.current_step = "flow_completed"
            document.completed_at = document.completed_at or datetime.utcnow()
        else:
            document.status = "return_flow"
            if (
                current_status == "return_flow"
                and (document.current_step or "").strip().lower() == "return_initiated"
                and returned_total > 0
                and transferred_total <= 0
            ):
                document.current_step = "return_initiated"
            else:
                document.current_step = "item_level_flow"
            document.completed_at = None
    elif depleted_total > 0 and remaining_total <= 0:
        document.status = "depleted"
        document.current_step = "depleted"
        document.requester_status = "depleted"
        document.remaining_qty = 0.0
        document.completed_at = datetime.utcnow()
    elif issued_total > 0 or current_status == "store_issued" or depleted_total > 0:
        document.status = "store_issued"
        document.current_step = "using"
        document.store_status = "issued"
        document.completed_at = None
    elif current_status == "store_preparing":
        document.status = "store_preparing"
        document.current_step = "store_preparing"
        document.store_status = "preparing"
        document.completed_at = None
    else:
        document.status = "requested"
        document.current_step = "item_level_flow"
        document.store_status = None
        document.completed_at = None

    document.updated_at = datetime.utcnow()


def _delete_item_actions(document_id: int, item_ref: int) -> None:
    actions = (
        MaterialFlowAction.query.filter(
            MaterialFlowAction.document_id == document_id,
            MaterialFlowAction.action.in_(["return_item", "transfer_item", "deplete_item"]),
        )
        .order_by(MaterialFlowAction.created_at.desc(), MaterialFlowAction.id.desc())
        .all()
    )
    for action in actions:
        if _extract_item_ref_from_note(action.note) == item_ref:
            db.session.delete(action)


def _remove_one_source_transfer_action(source_doc_id: int, item_ref: int, qty_transfer: float) -> None:
    actions = (
        MaterialFlowAction.query.filter_by(document_id=source_doc_id, action="transfer_item")
        .order_by(MaterialFlowAction.created_at.desc(), MaterialFlowAction.id.desc())
        .all()
    )
    for action in actions:
        if _extract_item_ref_from_note(action.note) != item_ref:
            continue
        if action.quantity is not None and abs(_to_float(action.quantity) - _to_float(qty_transfer)) > 1e-6:
            continue
        db.session.delete(action)
        break


def _extract_item_ref_from_note(note: str | None) -> int | None:
    if not note or not isinstance(note, str):
        return None
    match = re.search(r"Item\s*#\s*(\d+)", note)
    if not match:
        return None
    try:
        return int(match.group(1))
    except (TypeError, ValueError):
        return None


def _delete_notifications_for_document(doc_no: str | None) -> None:
    normalized = (doc_no or "").strip()
    if not normalized:
        return
    Notification.query.filter(Notification.title == f"[Material Flow] {normalized}").delete(synchronize_session=False)


def _find_source_request(document: MaterialFlowDocument) -> MaterialRequest | None:
    if not document.source_document_id or document.source_item_no is None:
        return None

    source_request = MaterialRequest.query.filter_by(
        document_id=document.source_document_id,
        item_no=document.source_item_no,
    ).first()
    if source_request:
        return source_request
    return MaterialRequest.query.filter_by(
        document_id=document.source_document_id,
        id=document.source_item_no,
    ).first()


def _remove_source_transfer_link(document: MaterialFlowDocument) -> None:
    if not document.source_document_id:
        return

    source_doc = MaterialFlowDocument.query.get(document.source_document_id)
    if not source_doc:
        return

    source_request = _find_source_request(document)
    candidate = None
    transfer_rows = (
        MaterialTransfer.query.filter_by(document_id=source_doc.id)
        .order_by(MaterialTransfer.created_at.desc(), MaterialTransfer.id.desc())
        .all()
    )
    for row in transfer_rows:
        if source_request and row.request_id != source_request.id:
            continue
        if abs(_to_float(row.qty_transfer) - _to_float(document.requested_qty)) > 1e-6:
            continue
        candidate = row
        break
    if candidate is None and source_request is not None:
        for row in transfer_rows:
            if row.request_id == source_request.id:
                candidate = row
                break

    if candidate is not None:
        db.session.delete(candidate)

    if source_request is not None:
        _remove_one_source_transfer_action(
            source_doc_id=source_doc.id,
            item_ref=source_request.item_no or source_request.id,
            qty_transfer=_to_float(document.requested_qty),
        )

    MaterialFlowAction.query.filter(
        MaterialFlowAction.document_id == source_doc.id,
        MaterialFlowAction.action == "transfer_spawn_request",
        MaterialFlowAction.note.contains(document.doc_no),
    ).delete(synchronize_session=False)

    _refresh_document_rollups(source_doc)


def _delete_document_tree(
    document: MaterialFlowDocument,
    deleted_doc_nos: List[str],
    *,
    cleanup_source: bool,
) -> None:
    child_documents = (
        MaterialFlowDocument.query.filter(MaterialFlowDocument.source_document_id == document.id)
        .order_by(MaterialFlowDocument.created_at.desc(), MaterialFlowDocument.id.desc())
        .all()
    )
    for child in child_documents:
        _delete_document_tree(child, deleted_doc_nos, cleanup_source=False)

    if cleanup_source:
        _remove_source_transfer_link(document)

    _delete_notifications_for_document(document.doc_no)
    deleted_doc_nos.append(document.doc_no)
    db.session.delete(document)


def _apply_document_totals(document: MaterialFlowDocument, item_summaries: List[dict]) -> None:
    if (document.status or "").strip().lower() in TERMINAL_DOCUMENT_STATUSES:
        document.updated_at = datetime.utcnow()
        if (document.status or "").strip().lower() == "depleted":
            document.remaining_qty = 0.0
        return

    requested_total = sum(item["requestedQty"] for item in item_summaries)
    returned_total = sum(item["returnedQty"] for item in item_summaries)
    transferred_total = sum(item["transferredQty"] for item in item_summaries)
    remaining_total = sum(item["remainingQty"] for item in item_summaries)

    document.requested_qty = requested_total
    document.return_qty = returned_total
    document.transfer_qty = transferred_total
    document.remaining_qty = remaining_total

    if remaining_total <= 0 and (returned_total > 0 or transferred_total > 0):
        document.status = "returned"
        document.current_step = "flow_completed"
        document.completed_at = document.completed_at or datetime.utcnow()
    elif returned_total > 0 or transferred_total > 0:
        document.status = "return_flow"
        document.current_step = "item_level_flow"
        document.completed_at = None
    else:
        document.status = "requested"
        document.current_step = "item_level_flow"
        document.completed_at = None
    document.updated_at = datetime.utcnow()


def _document_payload(document: MaterialFlowDocument) -> dict:
    item_summaries = _build_item_summaries(document)
    payload = document.to_dict()
    payload["requestedQty"] = round(sum(item["requestedQty"] for item in item_summaries), 4)
    payload["issuedQty"] = round(sum(_to_float(item.get("inputQty")) for item in item_summaries), 4)
    payload["returnQty"] = round(sum(item["returnedQty"] for item in item_summaries), 4)
    payload["transferQty"] = round(sum(item["transferredQty"] for item in item_summaries), 4)
    payload["remainingQty"] = round(sum(item["remainingQty"] for item in item_summaries), 4)
    payload["statusLabel"] = _status_label(document.status)
    payload["createdAt"] = _as_utc_iso(document.created_at)
    payload["updatedAt"] = _as_utc_iso(document.updated_at)
    payload["completedAt"] = _as_utc_iso(document.completed_at)
    # Re-map from model rows to guarantee timezone-aware strings.
    payload["actions"] = [
        {
            "id": row.id,
            "action": row.action,
            "actorRole": row.actor_role,
            "actorName": row.actor_name,
            "note": row.note,
            "quantity": row.quantity,
            "createdAt": _as_utc_iso(row.created_at),
        }
        for row in (document.actions or [])
    ]
    child_docs = (
        MaterialFlowDocument.query.filter(MaterialFlowDocument.source_document_id == document.id)
        .order_by(MaterialFlowDocument.created_at.desc())
        .all()
    )
    payload["generatedDocuments"] = [
        {
            "id": child.id,
            "docNo": child.doc_no,
            "status": child.status,
            "statusLabel": _status_label(child.status),
            "sourceTransferKind": child.source_transfer_kind,
            "createdAt": _as_utc_iso(child.created_at),
        }
        for child in child_docs
    ]
    payload["items"] = item_summaries
    return payload


@material_bp.route("/dashboard", methods=["GET"])
def material_dashboard():
    limit = request.args.get("limit", type=int) or 12
    try:
        dashboard = material_service.get_dashboard(limit=limit)
        return jsonify(dashboard), 200
    except MaterialServiceError as error:
        current_app.logger.error("Failed to generate material dashboard: %s", error)
        return jsonify({"status": "error", "message": str(error)}), 500


@material_bp.route("/health", methods=["GET"])
def material_health():
    try:
        total = MaterialFlowDocument.query.count()
        completed = MaterialFlowDocument.query.filter(
            func.lower(MaterialFlowDocument.status).in_(["completed", "returned", "depleted"])
        ).count()
        backlog = max(total - (completed or 0), 0)
        latest = (
            MaterialFlowDocument.query.order_by(MaterialFlowDocument.updated_at.desc().nullslast())
            .with_entities(MaterialFlowDocument.updated_at)
            .first()
        )
        report_health_status("material", True, backlog=backlog)
        return (
            jsonify(
                {
                    "status": "ok",
                    "documents": total,
                    "backlog": backlog,
                    "latestUpdate": latest.updated_at.isoformat() if latest and latest.updated_at else None,
                }
            ),
            200,
        )
    except Exception as error:
        current_app.logger.error("Material health check failed: %s", error)
        report_health_status("material", False)
        return jsonify({"status": "error", "message": str(error)}), 500


@material_bp.route("/request", methods=["POST"])
def create_request():
    """Requester submits a withdraw request with one or many line items."""
    data = request.get_json() or {}
    items = _normalize_request_items(data)
    if not items:
        return jsonify({"message": "At least one valid request item is required"}), 400

    first_item = items[0]
    total_qty = sum(item["qty"] for item in items)
    requester_id = (data.get("requesterId") or "").strip() or None
    try:
        section = _validate_choice(first_item.get("section"), SECTION_OPTIONS, "section")
        withdraw_reason = _validate_choice(data.get("withdrawReason"), WITHDRAW_REASON_OPTIONS, "withdraw reason")
        model_name = _validate_choice(data.get("model"), MODEL_OPTIONS, "model")
        remark = _validate_choice(data.get("remark") or first_item.get("remark"), REMARK_OPTIONS, "remark")
        budget_no = (first_item.get("budgetNo") or "").strip() or _default_budget_from_withdraw_reason(withdraw_reason)
        budget_no = _validate_choice(budget_no, MATERIAL_BUDGET_OPTIONS, "budget type")
        source_transfer_kind = _validate_choice(data.get("sourceTransferKind"), TRANSFER_KIND_OPTIONS, "source transfer kind")
    except ValueError as error:
        return jsonify({"message": str(error)}), 400
    if not section or not withdraw_reason or not model_name or not remark or not budget_no:
        return jsonify({"message": "section, withdrawReason, model, remark, and budget type are required"}), 400
    expected_budget_no = _default_budget_from_withdraw_reason(withdraw_reason)
    if expected_budget_no and budget_no != expected_budget_no:
        return jsonify({"message": f"Budget type must match withdraw reason ({expected_budget_no})"}), 400

    invalid_materials = [item["material"] for item in items if item["material"] not in MATERIAL_PART_NAME_OPTIONS]
    if invalid_materials:
        return jsonify({"message": f"Invalid material part name: {invalid_materials[0]}"}), 400

    source_doc_no = (data.get("sourceDocNo") or "").strip() or None
    source_item_no = data.get("sourceItemNo")
    try:
        source_item_no = int(source_item_no) if source_item_no not in (None, "") else None
    except (TypeError, ValueError):
        source_item_no = None
    source_document = (
        MaterialFlowDocument.query.filter_by(doc_no=source_doc_no).first() if source_doc_no else None
    )

    doc = MaterialFlowDocument(
        doc_no=material_service.generate_doc_no(),
        material=first_item["material"],
        part_no=first_item["partNo"],
        requested_qty=total_qty,
        budget_no=budget_no,
        line_no=first_item.get("lineNo"),
        section=section,
        remark=remark,
        requester_name=data.get("requesterName"),
        requester_email=data.get("requesterEmail"),
        source_document_id=source_document.id if source_document else None,
        source_doc_no=source_document.doc_no if source_document else source_doc_no,
        source_item_no=source_item_no,
        source_transfer_kind=source_transfer_kind,
        status="requested",
        current_step="item_level_flow",
        remaining_qty=total_qty,
        last_note=data.get("remark") or (
            f"Requester ID: {requester_id}" if requester_id else None
        ),
    )
    db.session.add(doc)
    db.session.flush()

    for item in items:
        db.session.add(
            MaterialRequest(
                document_id=doc.id,
                material=item["material"],
                part_no=item["partNo"],
                qty=item["qty"],
                lot_no=item.get("lotNo"),
                input_qty=item.get("inputQty"),
                budget_no=budget_no,
                line_no=item.get("lineNo"),
                section=section,
                remark=remark,
                action_by=data.get("actionBy") or doc.requester_name,
                action_role=data.get("actionRole") or "requester",
                status_after="requested",
                item_no=item["itemNo"],
            )
        )

    create_note_parts = [f"Created {len(items)} item(s)"]
    if source_doc_no:
        create_note_parts.append(f"From {source_doc_no}")
    if source_item_no:
        create_note_parts.append(f"Source item #{source_item_no}")
    if source_transfer_kind:
        create_note_parts.append(source_transfer_kind)
    if requester_id:
        create_note_parts.append(f"Requester ID: {requester_id}")
    if withdraw_reason:
        create_note_parts.append(f"Reason: {withdraw_reason}")
    if model_name:
        create_note_parts.append(f"Model: {model_name}")

    db.session.add(
        MaterialFlowAction(
            document_id=doc.id,
            action="request_create_from_transfer" if source_doc_no and source_transfer_kind else "request_create",
            actor_role=data.get("actionRole") or "requester",
            actor_name=data.get("actionBy") or doc.requester_name,
            note=" | ".join(create_note_parts),
            quantity=total_qty,
        )
    )

    record_audit_log(
        module="material_flow",
        action="request_create",
        actor_email=doc.requester_email,
        actor_role=data.get("actionRole") or "requester",
        actor_name=data.get("actionBy") or doc.requester_name,
        reference=doc.doc_no,
        description=f"{doc.requester_name or doc.requester_email} created material withdraw request.",
        metadata={
            "item_count": len(items),
            "qty_total": total_qty,
            "requester_id": requester_id,
            "withdraw_reason": withdraw_reason,
            "model": model_name,
        },
    )

    _create_notifications(doc, ["store"], f"มีคำขอเบิกวัสดุใหม่ {doc.doc_no} ({len(items)} รายการ)")
    db.session.commit()

    return (
        jsonify(
            {
                "message": "Material request saved successfully",
                "document": _document_payload(doc),
            }
        ),
        201,
    )


@material_bp.route("/return", methods=["POST"])
def return_material():
    """Return material for one request line item."""
    data = request.get_json() or {}
    doc = _find_document(data)
    if not doc:
        return jsonify({"message": "Material document not found"}), 404
    if (doc.status or "").strip().lower() in TERMINAL_DOCUMENT_STATUSES:
        return jsonify({"message": f"Document already closed with status {doc.status}"}), 400

    request_id = data.get("requestId")
    if not request_id:
        return jsonify({"message": "requestId is required"}), 400

    request_item = MaterialRequest.query.filter_by(id=request_id, document_id=doc.id).first()
    if not request_item:
        return jsonify({"message": "Request item not found"}), 404

    qty_return = _to_float(data.get("qtyReturn"))
    if qty_return <= 0:
        return jsonify({"message": "qtyReturn must be greater than 0"}), 400

    item_summaries = _build_item_summaries(doc)
    summary = next((item for item in item_summaries if item["requestId"] == request_item.id), None)
    if not summary:
        return jsonify({"message": "Request item summary not found"}), 400

    max_returnable = max(summary["remainingQty"], 0.0)
    if qty_return > max_returnable:
        return (
            jsonify(
                {
                    "message": "qtyReturn exceeds remaining returnable quantity",
                    "availableQty": round(max_returnable, 4),
                }
            ),
            400,
        )

    db.session.add(
        MaterialReturn(
            document_id=doc.id,
            request_id=request_item.id,
            material=request_item.material,
            part_no=request_item.part_no,
            qty_return=qty_return,
            line_no=request_item.line_no,
            reason=data.get("reason"),
            note=data.get("note"),
            action_by=data.get("actionBy"),
            action_role=data.get("actionRole") or "requester",
            status_after="return_flow",
        )
    )

    operator_id = (data.get("operatorId") or data.get("actionId") or "").strip() or None

    db.session.add(
        MaterialFlowAction(
            document_id=doc.id,
            action="return_item",
            actor_role=data.get("actionRole") or "requester",
            actor_name=data.get("actionBy"),
            note=" | ".join(
                part
                for part in [
                    f"Item #{request_item.item_no or request_item.id}",
                    f"Operator ID: {operator_id}" if operator_id else None,
                    data.get("reason"),
                    data.get("note"),
                ]
                if part
            ),
            quantity=qty_return,
        )
    )

    refreshed = _build_item_summaries(doc)
    # Include pending in-memory return action in totals.
    for item in refreshed:
        if item["requestId"] == request_item.id:
            item["returnedQty"] = round(item["returnedQty"] + qty_return, 4)
            item["remainingQty"] = 0.0
            item["availableTransferQty"] = 0.0
            item["status"] = "closed"
            break
    _apply_document_totals(doc, refreshed)
    if (doc.status or "").strip().lower() != "returned":
        doc.status = "return_flow"
        doc.current_step = "return_initiated"
        doc.completed_at = None
    doc.last_note = data.get("note") or data.get("reason") or doc.last_note

    _create_notifications(doc, ["store"], f"มีการคืนวัสดุสำหรับ {doc.doc_no} (item #{request_item.item_no or request_item.id})")

    record_audit_log(
        module="material_flow",
        action="return_material",
        actor_email=data.get("actionEmail"),
        actor_role=data.get("actionRole") or "requester",
        actor_name=data.get("actionBy"),
        reference=doc.doc_no,
        description=f"Material return recorded ({qty_return}) for {doc.doc_no}",
        metadata={
            "request_id": request_item.id,
            "item_no": request_item.item_no,
            "qty_return": qty_return,
            "note": data.get("note"),
        },
    )

    db.session.commit()
    return jsonify({"message": "Material return recorded", "document": _document_payload(doc)}), 201


@material_bp.route("/transfer", methods=["POST"])
def transfer_material():
    """Transfer material for one request line item.

    Business rule:
    - Return/Transfer closes the source item in one round.
    - Setup transfer continues in a new withdraw request with the qty the requester entered.
    """
    data = request.get_json() or {}
    doc = _find_document(data)
    if not doc:
        return jsonify({"message": "Material document not found"}), 404
    if (doc.status or "").strip().lower() in TERMINAL_DOCUMENT_STATUSES:
        return jsonify({"message": f"Document already closed with status {doc.status}"}), 400

    request_id = data.get("requestId")
    if not request_id:
        return jsonify({"message": "requestId is required"}), 400

    request_item = MaterialRequest.query.filter_by(id=request_id, document_id=doc.id).first()
    if not request_item:
        return jsonify({"message": "Request item not found"}), 404

    requested_transfer_qty = _to_float(data.get("qtyTransfer"))
    if requested_transfer_qty <= 0:
        return jsonify({"message": "qtyTransfer must be greater than 0"}), 400

    operator_id = (data.get("operatorId") or data.get("actionId") or "").strip() or None
    try:
        transfer_kind = _validate_choice(data.get("transferKind"), TRANSFER_KIND_OPTIONS, "transfer kind")
        new_withdraw_reason = _validate_choice(data.get("newWithdrawReason"), WITHDRAW_REASON_OPTIONS, "withdraw reason")
        new_budget_type = (data.get("newBudgetType") or "").strip() or _default_budget_from_withdraw_reason(new_withdraw_reason)
        if new_budget_type:
            new_budget_type = _validate_choice(new_budget_type, MATERIAL_BUDGET_OPTIONS, "budget type")
    except ValueError as error:
        return jsonify({"message": str(error)}), 400
    expected_new_budget = _default_budget_from_withdraw_reason(new_withdraw_reason)
    if expected_new_budget and new_budget_type and new_budget_type != expected_new_budget:
        return jsonify({"message": f"Budget type must match withdraw reason ({expected_new_budget})"}), 400
    is_setup_transfer = transfer_kind == TRANSFER_KIND_SETUP

    item_summaries = _build_item_summaries(doc)
    summary = next((item for item in item_summaries if item["requestId"] == request_item.id), None)
    if not summary:
        return jsonify({"message": "Request item summary not found"}), 400

    max_transferable = max(summary["remainingQty"], 0.0)
    if max_transferable <= 0:
        return (
            jsonify(
                {
                    "message": "No issued quantity remaining for transfer",
                    "availableQty": 0,
                }
            ),
            400,
        )

    if requested_transfer_qty > max_transferable:
        return (
            jsonify(
                {
                    "message": "qtyTransfer exceeds remaining issued quantity available for transfer",
                    "availableQty": round(max_transferable, 4),
                }
            ),
            400,
        )

    source_transfer_qty = requested_transfer_qty
    transfer_note = " | ".join(
        part
        for part in [
            (data.get("note") or "").strip() or None,
        ]
        if part
    ) or None

    db.session.add(
        MaterialTransfer(
            document_id=doc.id,
            request_id=request_item.id,
            material=request_item.material,
            part_no=request_item.part_no,
            qty_transfer=source_transfer_qty,
            from_line=data.get("fromLine") or request_item.line_no,
            to_line=data.get("toLine"),
            note=transfer_note,
            action_by=data.get("actionBy"),
            action_role=data.get("actionRole") or "requester",
            status_after="return_flow",
        )
    )

    generated_doc = None

    db.session.add(
        MaterialFlowAction(
            document_id=doc.id,
            action="transfer_item",
            actor_role=data.get("actionRole") or "requester",
            actor_name=data.get("actionBy"),
            note=" | ".join(
                part
                for part in [
                    f"Item #{request_item.item_no or request_item.id}",
                    f"Operator ID: {operator_id}" if operator_id else None,
                    f"Transfer: {transfer_kind}" if transfer_kind else None,
                    data.get("note"),
                ]
                if part
            ),
            quantity=source_transfer_qty,
        )
    )

    refreshed = _build_item_summaries(doc)
    # Include pending in-memory transfer action in totals.
    for item in refreshed:
        if item["requestId"] == request_item.id:
            item["transferredQty"] = round(item["transferredQty"] + source_transfer_qty, 4)
            item["remainingQty"] = 0.0
            item["availableTransferQty"] = 0.0
            item["status"] = "closed"
            break
    _apply_document_totals(doc, refreshed)
    if (doc.status or "").strip().lower() != "returned":
        doc.status = "return_flow"
        doc.current_step = "item_level_flow"
        doc.completed_at = None
    doc.last_note = data.get("note") or doc.last_note

    _create_notifications(
        doc,
        ["store"],
        (
            f"มีการโอนวัสดุแบบ Setup สำหรับ {doc.doc_no} (item #{request_item.item_no or request_item.id})"
            if is_setup_transfer
            else f"มีการโอนวัสดุแบบ Mass สำหรับ {doc.doc_no} (item #{request_item.item_no or request_item.id})"
        ),
    )

    record_audit_log(
        module="material_flow",
        action="transfer_material",
        actor_email=data.get("actionEmail"),
        actor_role=data.get("actionRole") or "requester",
        actor_name=data.get("actionBy"),
        reference=doc.doc_no,
        description=f"Material transfer recorded ({source_transfer_qty}) for {doc.doc_no}",
        metadata={
            "request_id": request_item.id,
            "item_no": request_item.item_no,
            "from_line": data.get("fromLine") or request_item.line_no,
            "to_line": data.get("toLine"),
            "qty_transfer": source_transfer_qty,
            "requested_setup_qty": requested_transfer_qty if is_setup_transfer else None,
            "transfer_kind": transfer_kind,
            "new_withdraw_reason": new_withdraw_reason,
            "new_budget_type": new_budget_type,
        },
    )

    db.session.commit()
    payload = {
        "message": "Setup transfer recorded. Continue in Withdraw Form" if is_setup_transfer else "Mass transfer completed",
        "document": _document_payload(doc),
    }
    return jsonify(payload), 201


@material_bp.route("/deplete", methods=["POST"])
def deplete_material():
    """Mark a document or a single request line item as depleted."""
    data = request.get_json() or {}
    doc = _find_document(data)
    if not doc:
        return jsonify({"message": "Material document not found"}), 404

    if (doc.status or "").strip().lower() in TERMINAL_DOCUMENT_STATUSES:
        return jsonify({"message": f"Document already closed with status {doc.status}"}), 400

    actor_role = (data.get("actionRole") or "requester").strip().lower()
    actor_name = data.get("actionBy")
    operator_id = (data.get("operatorId") or data.get("actionId") or "").strip() or None
    note = (data.get("note") or "").strip() or None
    now = datetime.utcnow()
    request_id = data.get("requestId")

    if request_id not in (None, ""):
        try:
            request_id = int(request_id)
        except (TypeError, ValueError):
            return jsonify({"message": "requestId must be a valid integer"}), 400

        request_item = MaterialRequest.query.filter_by(id=request_id, document_id=doc.id).first()
        if not request_item:
            return jsonify({"message": "Request item not found"}), 404

        item_summaries = _build_item_summaries(doc)
        item_summary = next((item for item in item_summaries if item["requestId"] == request_item.id), None)
        if not item_summary:
            return jsonify({"message": "Request item summary not found"}), 400

        qty_depleted = _to_float(item_summary.get("remainingQty"))
        if qty_depleted <= 0:
            issued_or_requested = _to_float(item_summary.get("inputQty")) or _to_float(item_summary.get("requestedQty"))
            if issued_or_requested > 0 and _to_float(item_summary.get("returnedQty")) <= 0 and _to_float(item_summary.get("transferredQty")) <= 0:
                qty_depleted = issued_or_requested
            else:
                return jsonify({"message": f"Item #{request_item.item_no or request_item.id} has no remaining quantity to deplete"}), 400

        item_ref = request_item.item_no or request_item.id
        doc.actions.append(
            MaterialFlowAction(
                document_id=doc.id,
                action="deplete_item",
                actor_role=actor_role,
                actor_name=actor_name,
                note=" | ".join(
                    part
                    for part in [
                        f"Item #{item_ref}",
                        "Status = Depleted",
                        f"Operator ID: {operator_id}" if operator_id else None,
                        note,
                    ]
                    if part
                ),
                quantity=round(qty_depleted, 4),
            )
        )
        request_item.status_after = "depleted"
        _refresh_document_rollups(doc)
        doc.updated_at = now
        doc.last_note = note or f"Depleted item #{item_ref}"
        if (doc.status or "").strip().lower() != "depleted":
            doc.completed_at = None

        record_audit_log(
            module="material_flow",
            action="deplete_material_item",
            actor_email=data.get("actionEmail"),
            actor_role=actor_role,
            actor_name=actor_name,
            reference=doc.doc_no,
            description=f"Material item #{item_ref} in {doc.doc_no} marked depleted",
            metadata={
                "request_id": request_item.id,
                "item_no": item_ref,
                "qty_depleted": round(qty_depleted, 4),
                "operator_id": operator_id,
                "note": note,
            },
        )

        db.session.commit()
        return (
            jsonify(
                {
                    "message": f"Material item #{item_ref} marked depleted",
                    "document": _document_payload(doc),
                }
            ),
            200,
        )

    doc.status = "depleted"
    doc.current_step = "depleted"
    doc.requester_status = "depleted"
    doc.remaining_qty = 0.0
    doc.completed_at = now
    doc.updated_at = now
    doc.last_note = note or "Depleted by requester"

    db.session.add(
        MaterialFlowAction(
            document_id=doc.id,
            action="deplete_document",
            actor_role=actor_role,
            actor_name=actor_name,
            note=" | ".join(
                part
                for part in [
                    "Status = Depleted",
                    f"Operator ID: {operator_id}" if operator_id else None,
                    note,
                ]
                if part
            ),
            quantity=None,
        )
    )

    record_audit_log(
        module="material_flow",
        action="deplete_material",
        actor_email=data.get("actionEmail"),
        actor_role=actor_role,
        actor_name=actor_name,
        reference=doc.doc_no,
        description=f"Material document {doc.doc_no} marked depleted",
        metadata={"operator_id": operator_id, "note": note},
    )

    db.session.commit()
    return jsonify({"message": "Material document marked depleted", "document": _document_payload(doc)}), 200


@material_bp.route("/document/<int:doc_id>/delete", methods=["POST"])
def delete_material_document(doc_id: int):
    payload = request.get_json() or {}
    actor, error = _resolve_admin_actor(payload)
    if error:
        return error

    doc = MaterialFlowDocument.query.get(doc_id)
    if not doc:
        return jsonify({"message": "Material document not found"}), 404

    reference = doc.doc_no
    deleted_doc_nos: List[str] = []
    deleted_item_count = len(doc.requests or [])

    _delete_document_tree(doc, deleted_doc_nos, cleanup_source=bool(doc.source_document_id))
    db.session.commit()

    record_audit_log(
        module="material_flow",
        action="delete_document",
        actor_email=actor.get("email"),
        actor_role=actor.get("role"),
        actor_name=actor.get("name"),
        reference=reference,
        description=f"Deleted material document {reference}",
        metadata={
            "deleted_doc_count": len(deleted_doc_nos),
            "deleted_doc_nos": deleted_doc_nos,
            "deleted_item_count": deleted_item_count,
        },
    )

    return (
        jsonify(
            {
                "message": "Material document deleted",
                "deletedDocuments": deleted_doc_nos,
                "deletedItemCount": deleted_item_count,
            }
        ),
        200,
    )


@material_bp.route("/document/<int:doc_id>/request/<int:request_id>/delete", methods=["POST"])
def delete_material_request_item(doc_id: int, request_id: int):
    payload = request.get_json() or {}
    actor, error = _resolve_admin_actor(payload)
    if error:
        return error

    doc = MaterialFlowDocument.query.get(doc_id)
    if not doc:
        return jsonify({"message": "Material document not found"}), 404

    request_item = MaterialRequest.query.filter_by(id=request_id, document_id=doc.id).first()
    if not request_item:
        return jsonify({"message": "Request item not found"}), 404

    item_ref = request_item.item_no or request_item.id
    deleted_doc_nos: List[str] = []
    child_documents = (
        MaterialFlowDocument.query.filter(
            MaterialFlowDocument.source_document_id == doc.id,
            MaterialFlowDocument.source_item_no == item_ref,
        )
        .order_by(MaterialFlowDocument.created_at.desc(), MaterialFlowDocument.id.desc())
        .all()
    )
    for child in child_documents:
        _delete_document_tree(child, deleted_doc_nos, cleanup_source=True)

    for entry in MaterialReturn.query.filter_by(document_id=doc.id, request_id=request_item.id).all():
        db.session.delete(entry)
    for entry in MaterialTransfer.query.filter_by(document_id=doc.id, request_id=request_item.id).all():
        db.session.delete(entry)

    _delete_item_actions(doc.id, item_ref)
    db.session.delete(request_item)
    db.session.flush()

    if MaterialRequest.query.filter_by(document_id=doc.id).count() == 0:
        _delete_document_tree(doc, deleted_doc_nos, cleanup_source=bool(doc.source_document_id))
        db.session.commit()
        record_audit_log(
            module="material_flow",
            action="delete_request_item",
            actor_email=actor.get("email"),
            actor_role=actor.get("role"),
            actor_name=actor.get("name"),
            reference=doc.doc_no,
            description=f"Deleted last material item from {doc.doc_no}; document removed",
            metadata={
                "request_id": request_id,
                "item_no": item_ref,
                "deleted_doc_nos": deleted_doc_nos,
                "document_deleted": True,
            },
        )
        return (
            jsonify(
                {
                    "message": "Request item deleted and document removed",
                    "documentDeleted": True,
                    "deletedDocuments": deleted_doc_nos,
                }
            ),
            200,
        )

    _refresh_document_rollups(doc)
    db.session.commit()

    record_audit_log(
        module="material_flow",
        action="delete_request_item",
        actor_email=actor.get("email"),
        actor_role=actor.get("role"),
        actor_name=actor.get("name"),
        reference=doc.doc_no,
        description=f"Deleted item #{item_ref} from material document {doc.doc_no}",
        metadata={
            "request_id": request_id,
            "item_no": item_ref,
            "deleted_generated_doc_nos": deleted_doc_nos,
            "document_deleted": False,
        },
    )

    return (
        jsonify(
            {
                "message": "Request item deleted",
                "documentDeleted": False,
                "deletedDocuments": deleted_doc_nos,
                "document": _document_payload(doc),
            }
        ),
        200,
    )


@material_bp.route("/document/<int:doc_id>/progress", methods=["PATCH"])
def update_progress(doc_id: int):
    """Legacy progress endpoint kept for store-side status updates."""
    doc = MaterialFlowDocument.query.get(doc_id)
    if not doc:
        return jsonify({"message": "Material document not found"}), 404

    data = request.get_json() or {}
    action_key = (data.get("action") or "").strip().lower()
    definition = PROGRESS_DEFINITIONS.get(action_key)
    if not definition:
        return jsonify({"message": "Unsupported action"}), 400
    if (doc.status or "").strip().lower() in TERMINAL_DOCUMENT_STATUSES:
        return jsonify({"message": f"Document already closed with status {doc.status}"}), 400

    actor_role = (data.get("actorRole") or "").strip().lower() or None
    actor_name = data.get("actorName")
    actor_id = (data.get("actorId") or data.get("storeId") or "").strip() or None
    material_lot_no = (data.get("materialLotNo") or "").strip() or None
    base_note = (data.get("note") or "").strip() or None
    action_quantity = data.get("quantity") or data.get("issuedQty")
    issue_items_payload = data.get("issueItems") if action_key == "store_issue" else None
    note_parts = [
        f"Operator ID: {actor_id}" if actor_id else None,
        f"Lot No: {material_lot_no}" if material_lot_no else None,
        base_note,
    ]
    note = " | ".join(part for part in note_parts if part) or None

    if action_key == "store_issue" and isinstance(issue_items_payload, list) and getattr(doc, "requests", None):
        request_map = {row.id: row for row in (doc.requests or [])}
        normalized_issue_map = {}
        for raw_item in issue_items_payload:
            if not isinstance(raw_item, dict):
                continue
            try:
                request_id = int(raw_item.get("requestId"))
            except (TypeError, ValueError):
                return jsonify({"message": "Each issue item must include a valid requestId"}), 400
            if request_id not in request_map:
                return jsonify({"message": f"Request item not found for requestId={request_id}"}), 400
            issued_qty = _to_float(raw_item.get("issuedQty"))
            lot_no = (raw_item.get("lotNo") or "").strip()
            if issued_qty <= 0:
                return jsonify({"message": f"Issue Qty must be greater than 0 for item #{request_map[request_id].item_no or request_id}"}), 400
            if not lot_no:
                return jsonify({"message": f"Material lot no. is required for item #{request_map[request_id].item_no or request_id}"}), 400
            normalized_issue_map[request_id] = {"issuedQty": issued_qty, "lotNo": lot_no}

        if request_map and len(normalized_issue_map) != len(request_map):
            return jsonify({"message": "Store issue must provide lot no. and issue qty for every item"}), 400

        total_issued_qty = 0.0
        issue_note_parts = [f"Operator ID: {actor_id}" if actor_id else None]
        for request_id, request_item in sorted(request_map.items(), key=lambda pair: ((pair[1].item_no or 0), pair[0])):
            issue_entry = normalized_issue_map.get(request_id)
            if not issue_entry:
                continue
            request_item.input_qty = issue_entry["issuedQty"]
            request_item.lot_no = issue_entry["lotNo"]
            request_item.status_after = "store_issued"
            total_issued_qty += issue_entry["issuedQty"]
            issue_note_parts.append(
                f"Item #{request_item.item_no or request_item.id}: Lot No: {issue_entry['lotNo']} | Qty: {issue_entry['issuedQty']}"
            )

        if base_note:
            issue_note_parts.append(base_note)

        doc.issued_qty = round(total_issued_qty, 4)
        doc.remaining_qty = round(total_issued_qty, 4)
        action_quantity = round(total_issued_qty, 4)
        note = " | ".join(part for part in issue_note_parts if part) or None

    if "status" in definition:
        doc.status = definition["status"]
    if "current_step" in definition:
        doc.current_step = definition["current_step"]
    if "store_status" in definition:
        doc.store_status = definition["store_status"]
    if definition.get("set_completed_at"):
        doc.completed_at = datetime.utcnow()
    elif action_key == "store_issue":
        doc.completed_at = None

    issued_qty = data.get("issuedQty")
    if issued_qty is not None and not (action_key == "store_issue" and isinstance(issue_items_payload, list)):
        try:
            doc.issued_qty = float(issued_qty)
            doc.remaining_qty = float(issued_qty)
        except (TypeError, ValueError):
            pass

    if material_lot_no and getattr(doc, "requests", None) and not (action_key == "store_issue" and isinstance(issue_items_payload, list)):
        for req in doc.requests:
            if not (req.lot_no or "").strip():
                req.lot_no = material_lot_no

    doc.last_note = note or doc.last_note
    doc.updated_at = datetime.utcnow()

    db.session.add(
        MaterialFlowAction(
            document_id=doc.id,
            action=action_key,
            actor_role=actor_role,
            actor_name=actor_name,
            note=note,
            quantity=action_quantity,
        )
    )

    record_audit_log(
        module="material_flow",
        action=action_key,
        actor_email=data.get("actorEmail") or data.get("actor_email"),
        actor_role=actor_role,
        actor_name=actor_name,
        reference=doc.doc_no,
        description=f"{actor_name or actor_role or 'System'} performed {action_key} on {doc.doc_no}",
        metadata={
            "note": note,
            "issuedQty": data.get("issuedQty"),
            "issueItems": issue_items_payload if isinstance(issue_items_payload, list) else None,
            "actorId": actor_id,
            "materialLotNo": material_lot_no,
        },
    )

    db.session.commit()
    return jsonify({"message": "Progress updated", "document": _document_payload(doc)}), 200


@material_bp.route("/all", methods=["GET"])
def get_all():
    """Aggregate data for reporting with line-item summaries."""
    documents = MaterialFlowDocument.query.order_by(MaterialFlowDocument.created_at.desc()).all()
    for doc in documents:
        _refresh_document_rollups(doc)
    db.session.commit()
    requests = MaterialRequest.query.order_by(MaterialRequest.created_at.desc()).all()
    returns = MaterialReturn.query.order_by(MaterialReturn.created_at.desc()).all()
    transfers = MaterialTransfer.query.order_by(MaterialTransfer.created_at.desc()).all()

    return (
        jsonify(
            {
                "documents": [_document_payload(doc) for doc in documents],
                "requests": [
                    {
                        "id": r.id,
                        "itemNo": r.item_no,
                        "material": r.material,
                        "partNo": r.part_no,
                        "qty": r.qty,
                        "lotNo": r.lot_no,
                        "inputQty": r.input_qty,
                        "budgetNo": r.budget_no,
                        "lineNo": r.line_no,
                        "section": r.section,
                        "remark": r.remark,
                        "documentId": r.document_id,
                        "docNo": r.document.doc_no if r.document else None,
                        "statusAfter": r.status_after,
                        "actionBy": r.action_by,
                        "actionRole": r.action_role,
                        "created_at": _as_utc_iso(r.created_at),
                    }
                    for r in requests
                ],
                "returns": [
                    {
                        "id": ret.id,
                        "requestId": ret.request_id,
                        "material": ret.material,
                        "partNo": ret.part_no,
                        "qtyReturn": ret.qty_return,
                        "lineNo": ret.line_no,
                        "reason": ret.reason,
                        "note": ret.note,
                        "documentId": ret.document_id,
                        "docNo": ret.document.doc_no if ret.document else None,
                        "statusAfter": ret.status_after,
                        "actionBy": ret.action_by,
                        "actionRole": ret.action_role,
                        "created_at": _as_utc_iso(ret.created_at),
                    }
                    for ret in returns
                ],
                "transfers": [
                    {
                        "id": tr.id,
                        "requestId": tr.request_id,
                        "material": tr.material,
                        "partNo": tr.part_no,
                        "qtyTransfer": tr.qty_transfer,
                        "fromLine": tr.from_line,
                        "toLine": tr.to_line,
                        "note": tr.note,
                        "documentId": tr.document_id,
                        "docNo": tr.document.doc_no if tr.document else None,
                        "statusAfter": tr.status_after,
                        "actionBy": tr.action_by,
                        "actionRole": tr.action_role,
                        "created_at": _as_utc_iso(tr.created_at),
                    }
                    for tr in transfers
                ],
            }
        ),
        200,
    )


@material_bp.route("/notifications", methods=["GET"])
def list_notifications():
    email = request.args.get("email")
    query = Notification.query.order_by(Notification.created_at.desc())
    if email:
        query = query.filter_by(user_email=email)
    limit = request.args.get("limit", type=int) or 20
    notifications = query.limit(limit).all()
    return (
        jsonify(
            [
                {
                    "id": note.id,
                    "email": note.user_email,
                    "title": note.title,
                    "message": note.message,
                    "is_read": note.is_read,
                    "created_at": _as_utc_iso(note.created_at),
                }
                for note in notifications
            ]
        ),
        200,
    )


@material_bp.route("/notifications/<int:notification_id>/read", methods=["PATCH"])
def mark_notification_read(notification_id: int):
    note = Notification.query.get(notification_id)
    if not note:
        return jsonify({"message": "Notification not found"}), 404
    note.is_read = True
    db.session.commit()
    return jsonify({"message": "Notification updated"}), 200
