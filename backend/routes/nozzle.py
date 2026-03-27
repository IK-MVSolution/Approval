from datetime import datetime
import re
from uuid import uuid4

import jwt
from flask import Blueprint, jsonify, request, current_app
from flask_login import current_user
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import selectinload

from extensions import cache, db
from models import Nozzle, NozzleEvent, NozzleMaintenancePlan, NozzleMaintenanceTask, NozzleMasterOption, User
from utils.audit import record_audit_log
from modules.nozzle import NozzleService, NozzleServiceError
from observability import report_health_status
from datetime import timedelta

nozzle_bp = Blueprint("nozzle", __name__)
nozzle_service = NozzleService()


@nozzle_bp.errorhandler(NozzleServiceError)
def handle_nozzle_service_error(error):
    return jsonify({"status": "error", "message": str(error)}), 500

VALID_STATUSES = {"Stock", "Ready", "Using", "Washing", "Cleaning", "NG", "Dispose", "Out"}
SPLIT_TAG_PATTERN = re.compile(r"^(?P<base>.+)-W[0-9a-f]{8}$", re.IGNORECASE)

ALLOWED_ACTIONS = {
    "withdraw": {
        "from": ["Stock"],
        "to": "Ready",
        "description": "Withdraw form submit → Status = Ready",
    },
    "start_using": {
        "from": ["Ready"],
        "to": "Using",
        "description": "Stamp date & time of using → Status = Using",
    },
    "to_cleaning": {
        "from": ["Ready"],
        "to": "Cleaning",
        "description": "Stamp date & time of cleaning → Status = Cleaning",
    },
    "return_for_wash": {
        "from": ["Using"],
        "to": "Cleaning",
        "description": "Update cleaning time → Status = Cleaning",
    },
    "wash_ok": {
        "from": ["Cleaning", "Washing"],
        "to": "Stock",
        "description": "Cleaning OK, send back to stock",
    },
    "wash_ng": {
        "from": ["Cleaning", "Washing"],
        "to": "Dispose",
        "description": "Cleaning NG, scrap → Status = Dispose",
    },
    "dispose": {
        "from": ["Ready"],
        "to": "Dispose",
        "description": "Stamp date & time of disposal, Reason of dispose → Status = Dispose",
    },
    "scan_out": {
        "from": ["Stock", "NG"],
        "to": "Out",
        "description": "Scan nozzle out of system",
    },
    "balance_stock": {
        "from": ["Stock"],
        "to": "Stock",
        "description": "Adjust stock quantity while keeping Status = Stock",
    },
}


def _parse_datetime(value):
    """Best-effort parser for various datetime formats."""
    return nozzle_service.parse_datetime(value)


def _serialize_nozzle(nozzle: Nozzle) -> dict:
    return nozzle_service.serialize_nozzle(nozzle)


def _parse_date_only(value):
    dt = nozzle_service.parse_datetime(value)
    if not dt:
        return None
    return dt


def _resolve_request_user():
    auth_header = request.headers.get("Authorization", "")
    if auth_header.startswith("Bearer "):
        token = auth_header.split("Bearer ", 1)[1].strip()
        try:
            decoded = jwt.decode(token, current_app.config["SECRET_KEY"], algorithms=["HS256"])
            user_id = decoded.get("user_id") or decoded.get("sub")
            if user_id:
                user = User.query.get(user_id)
                if user:
                    return user
        except (jwt.ExpiredSignatureError, jwt.InvalidTokenError):
            return None

    if getattr(current_user, "is_authenticated", False):
        return current_user

    return None


def _require_balance_stock_user():
    actor = _resolve_request_user()
    if actor is None:
        return None, (jsonify({"error": "Authentication required"}), 401)

    role = str(getattr(actor, "role", "") or "").strip().lower()
    if role not in {"admin", "store"}:
        return None, (jsonify({"error": "Only admin/store can balance stock"}), 403)

    return actor, None


def _require_admin_user():
    actor = _resolve_request_user()
    if actor is None:
        return None, (jsonify({"error": "Authentication required"}), 401)

    role = str(getattr(actor, "role", "") or "").strip().lower()
    if role != "admin":
        return None, (jsonify({"error": "Only admin can edit or delete nozzle records"}), 403)

    return actor, None


def _coerce_positive_int(value):
    try:
        parsed = int(value)
    except (TypeError, ValueError):
        return None
    return parsed if parsed >= 1 else None


def _resolve_stock_qty(nozzle: Nozzle) -> int:
    raw_qty = getattr(nozzle, "qty", None)
    if raw_qty in (None, ""):
        return 1
    try:
        parsed = int(raw_qty)
    except (TypeError, ValueError):
        return 1
    return parsed if parsed >= 0 else 0


def _normalize_merge_text(value) -> str | None:
    text = str(value or "").strip()
    return text or None


def _is_split_tag(tag_no: str | None) -> bool:
    return bool(SPLIT_TAG_PATTERN.match((tag_no or "").strip()))


def _extract_split_base_tag(tag_no: str | None) -> str | None:
    text = (tag_no or "").strip()
    if not text:
        return None
    match = SPLIT_TAG_PATTERN.match(text)
    return (match.group("base").strip() if match else text) or None


def _stock_merge_identity(nozzle: Nozzle) -> tuple[str | None, ...]:
    return (
        _normalize_merge_text(nozzle.nozzle_type),
        _normalize_merge_text(nozzle.model),
        _normalize_merge_text(nozzle.line),
        _normalize_merge_text(nozzle.section),
        _normalize_merge_text(nozzle.nozzle_name),
        _normalize_merge_text(nozzle.nozzle_part_no),
    )


def _find_stock_merge_target(nozzle: Nozzle) -> Nozzle | None:
    base_tag = _extract_split_base_tag(nozzle.tag_no)
    source_identity = _stock_merge_identity(nozzle)

    if base_tag and base_tag != _normalize_merge_text(nozzle.tag_no):
        preferred = Nozzle.query.filter(
            Nozzle.status == "Stock",
            Nozzle.id != nozzle.id,
            Nozzle.tag_no == base_tag,
        ).first()
        if preferred and _stock_merge_identity(preferred) == source_identity:
            return preferred

    candidates = (
        Nozzle.query.filter(
            Nozzle.status == "Stock",
            Nozzle.id != nozzle.id,
            Nozzle.nozzle_type == nozzle.nozzle_type,
            Nozzle.model == nozzle.model,
            Nozzle.line == nozzle.line,
            Nozzle.section == nozzle.section,
            Nozzle.nozzle_name == nozzle.nozzle_name,
            Nozzle.nozzle_part_no == nozzle.nozzle_part_no,
        )
        .order_by(Nozzle.id.asc())
        .all()
    )
    if not candidates:
        return None

    return sorted(
        candidates,
        key=lambda candidate: (
            candidate.tag_no != base_tag,
            _is_split_tag(candidate.tag_no),
            candidate.id,
        ),
    )[0]


def _restore_base_stock_tag(nozzle: Nozzle) -> None:
    base_tag = _extract_split_base_tag(nozzle.tag_no)
    if not base_tag or base_tag == nozzle.tag_no:
        return

    existing = Nozzle.query.filter(
        Nozzle.id != nozzle.id,
        Nozzle.tag_no == base_tag,
    ).first()
    if existing is None:
        nozzle.tag_no = base_tag


def _reassign_nozzle_dependencies(source: Nozzle, target: Nozzle) -> None:
    for event in list(source.events or []):
        event.nozzle = target

    plans = NozzleMaintenancePlan.query.filter(NozzleMaintenancePlan.nozzle_id == source.id).all()
    for plan in plans:
        plan.nozzle_id = target.id

    tasks = NozzleMaintenanceTask.query.filter(NozzleMaintenanceTask.nozzle_id == source.id).all()
    for task in tasks:
        task.nozzle_id = target.id


def _generate_split_tag(base_tag: str | None) -> str:
    raw_base = (base_tag or "").strip() or "NOZZLE"
    while True:
        suffix = f"-W{uuid4().hex[:8]}"
        candidate = f"{raw_base[: max(1, 64 - len(suffix))]}{suffix}"
        if not Nozzle.query.filter(Nozzle.tag_no == candidate).first():
            return candidate


def _assign_withdraw_fields(nozzle: Nozzle, payload: dict, issue_date: datetime, withdraw_qty: int) -> None:
    nozzle.issue_date = issue_date
    nozzle.requester_id = (payload.get("requesterId") or "").strip() or None
    nozzle.request_name = (payload.get("requestName") or "").strip() or None
    nozzle.withdraw_qty = withdraw_qty
    nozzle.qty = withdraw_qty
    nozzle.nozzle_qr_raw = (payload.get("nozzleQrRaw") or "").strip() or None
    nozzle.nozzle_model = (payload.get("nozzleModel") or "").strip() or None
    nozzle.nozzle_line_no = (payload.get("nozzleLineNo") or "").strip() or None
    nozzle.nozzle_number = (payload.get("nozzleNumber") or "").strip() or None
    nozzle.shank_number = (payload.get("shankNumber") or "").strip() or None
    nozzle.adhesive_batch_no = (payload.get("adhesiveBatchNo") or "").strip() or None
    nozzle.reason = (payload.get("reason") or "").strip() or None
    nozzle.scan_out_date = None


def _validate_withdraw_payload(payload):
    requester_id = (payload.get("requesterId") or "").strip()
    request_name = (payload.get("requestName") or "").strip()
    nozzle_qr_raw = (payload.get("nozzleQrRaw") or "").strip()
    nozzle_line_no = (payload.get("nozzleLineNo") or "").strip()
    nozzle_number = (payload.get("nozzleNumber") or "").strip()
    shank_number = (payload.get("shankNumber") or "").strip()
    reason = (payload.get("reason") or "").strip()
    withdraw_qty = _coerce_positive_int(payload.get("withdrawQty"))

    if not requester_id:
        return "requesterId is required"
    if not request_name:
        return "requestName is required"
    if withdraw_qty is None:
        return "withdrawQty must be an integer greater than 0"
    if not nozzle_qr_raw:
        return "nozzleQrRaw is required"
    if not nozzle_line_no or not nozzle_number or not shank_number:
        return "Nozzle QR code must include line no., nozzle no., and shank no."
    if not reason:
        return "reason is required"

    issue_date = payload.get("issueDate")
    if issue_date and _parse_datetime(issue_date) is None:
        return "Invalid issueDate format"

    return None


NOZZLE_OPTION_TYPES = {"model", "nozzle_name", "part_no", "reason"}
DEFAULT_NOZZLE_MASTER_OPTIONS = {
    "model": ["Iris", "Pine", "Trident", "Ranseur", "Kagra-LN05"],
    "nozzle_name": [
        "Iris V20's Multi Nozzle GND",
        "Iris V20's Multi Nozzle INS",
        "Iris V20's Multi Nozzle DRV(L)",
        "Iris V20's Multi Nozzle DRV(R)",
        "Multi-nozzle for INS(Pine)",
        "Multi-nozzle for DRV/GND(Pine)",
        "CLA INS 101A",
        "CLA DRV/GND 102A",
        "DSA INS1-0",
        "DSA GND3-0",
        "DSA DRV L1-0",
        "DSA DRV R1-0",
        "(DSA) GND Multi Nozzle (Trident 4.X)",
        "INS",
        "GND",
        "DRV-L",
        "DRV-R",
        "CLA-DRV",
        "CLA-GND",
        "CLA-SF1",
        "CLA-SF2",
        "DSA DRV L",
        "DSA DRV R",
        "DSA INS",
        "DSA FIL",
        "DSA GND",
    ],
    "part_no": [
        "MLN13-001-138",
        "MLN14-001-124",
        "MLN14-016-1L",
        "MLN14-016-1R",
        "MLN17-029-101A-R02",
        "MLN17-029-102A-R02",
        "MLN22-044-101A-R00",
        "MLN22-044-102A-R01",
        "MLN21-039-Q21-R01",
        "MLN21-039-Q43-R00",
        "MLN21-039M-QL1-R02",
        "MLN21-039M-QR1-R01",
        "MLN23-045-TL1-R01",
        "MLN23-045-TR1-R01",
        "MLN21-039-Q44",
        "MLN23-046-V21-R01",
        "MLN23-039-V31-R00",
        "MLN23-046-VL1 R00",
        "MLN23-046-VR1 R00",
        "MLN20-036-005-R00",
        "MLN20-036-006-R00",
        "MLN20-036-002-R00",
        "MLN20-036-003-R00",
        "MLN20-037-NL1-R01",
        "MLN20-037-NR1-R01",
        "MLN20-035-003A-R00",
        "KFN001-005-R02",
        "MLN20-035-005N-R00",
    ],
    "reason": ["Routine change", "Set up Line", "Nozzle Damage", "Prototype", "Trial", "Other"],
}


def _seed_nozzle_master_options_if_empty():
    """
    Seed defaults per option_type only when that type has never existed.
    This avoids breaking old DBs while still allowing users to delete options
    (inactive rows still count as "already existed", so deleted items won't reappear).
    """
    did_change = False
    for option_type, values in DEFAULT_NOZZLE_MASTER_OPTIONS.items():
        existing_for_type = (
            db.session.query(db.func.count(NozzleMasterOption.id))
            .filter(NozzleMasterOption.option_type == option_type)
            .scalar()
            or 0
        )
        if existing_for_type > 0:
            continue

        for idx, value in enumerate(values):
            db.session.add(
                NozzleMasterOption(
                    option_type=option_type,
                    value=value,
                    label=value,
                    sort_order=(idx + 1) * 10,
                    is_active=True,
                )
            )
        did_change = True

    if did_change:
        db.session.commit()


@nozzle_bp.route("/master-options", methods=["GET"])
def list_master_options():
    """List dropdown options by type. type=model|nozzle_name|part_no|reason (optional, returns all if omitted)."""
    _seed_nozzle_master_options_if_empty()
    option_type = (request.args.get("type") or "").strip().lower()
    query = NozzleMasterOption.query.filter(NozzleMasterOption.is_active.is_(True))
    if option_type and option_type in NOZZLE_OPTION_TYPES:
        query = query.filter(NozzleMasterOption.option_type == option_type)
    options = query.order_by(NozzleMasterOption.sort_order, NozzleMasterOption.value).all()
    return jsonify([o.to_dict() for o in options])


@nozzle_bp.route("/master-options", methods=["POST"])
def add_master_option():
    """Add a new dropdown option. Body: { \"optionType\": \"model\"|\"nozzle_name\"|\"part_no\"|\"reason\", \"value\": \"...\", \"label\": \"...\" (optional) }."""
    data = request.get_json() or {}
    option_type = (data.get("optionType") or data.get("option_type") or "").strip().lower()
    value = (data.get("value") or "").strip()
    if not option_type or option_type not in NOZZLE_OPTION_TYPES:
        return jsonify({"error": "optionType required and must be one of: model, nozzle_name, part_no, reason"}), 400
    if not value:
        return jsonify({"error": "value is required"}), 400
    label = (data.get("label") or value).strip() or value
    sort_order = data.get("sortOrder", data.get("sort_order"))
    if sort_order is None:
        max_order = (
            db.session.query(db.func.max(NozzleMasterOption.sort_order))
            .filter(NozzleMasterOption.option_type == option_type)
            .scalar()
        )
        sort_order = (max_order or 0) + 10
    existing = NozzleMasterOption.query.filter(
        NozzleMasterOption.option_type == option_type,
        NozzleMasterOption.value == value,
    ).first()
    if existing:
        return jsonify({"error": "Option already exists", "id": existing.id}), 409
    opt = NozzleMasterOption(
        option_type=option_type,
        value=value,
        label=label,
        sort_order=int(sort_order) if sort_order is not None else 0,
        is_active=True,
    )
    db.session.add(opt)
    db.session.commit()
    return jsonify(opt.to_dict()), 201


@nozzle_bp.route("/master-options/<int:opt_id>", methods=["DELETE"])
def delete_master_option(opt_id: int):
    """Remove or deactivate a dropdown option."""
    opt = NozzleMasterOption.query.get_or_404(opt_id)
    opt.is_active = False
    db.session.commit()
    return "", 204


@nozzle_bp.route("", methods=["GET"])
def list_nozzles():
    """Return list of nozzles, optionally filtered by status, section, line, or text search."""
    status = request.args.get("status")
    section = request.args.get("section")
    line = request.args.get("line")
    tag = request.args.get("tag")
    search = request.args.get("search") or request.args.get("q")

    query = Nozzle.query
    if status:
        query = query.filter(Nozzle.status == status)
    if section:
        query = query.filter(Nozzle.section == section)
    if line:
        query = query.filter(Nozzle.line == line)
    if tag:
        query = query.filter(Nozzle.tag_no == tag)
    if search:
        like_pattern = f"%{search.strip()}%"
        query = query.filter(
            db.or_(
                Nozzle.tag_no.ilike(like_pattern),
                Nozzle.line.ilike(like_pattern),
                Nozzle.model.ilike(like_pattern),
                Nozzle.user_issue.ilike(like_pattern),
                Nozzle.section.ilike(like_pattern),
            )
        )

    nozzles = (
        query.options(selectinload(Nozzle.events))
        .order_by(Nozzle.register_date.desc(), Nozzle.id.desc())
        .limit(500)
        .all()
    )
    return jsonify([_serialize_nozzle(nozzle) for nozzle in nozzles])


@nozzle_bp.route("/maintenance/plans", methods=["GET", "POST"])
def maintenance_plans():
    if request.method == "GET":
        plans = (
            NozzleMaintenancePlan.query.order_by(
                NozzleMaintenancePlan.next_due_date.asc().nullslast(),
                NozzleMaintenancePlan.id.desc(),
            )
            .limit(500)
            .all()
        )
        return jsonify([plan.to_dict() for plan in plans]), 200

    data = request.get_json() or {}
    nozzle_id = data.get("nozzleId")
    if not nozzle_id:
        return jsonify({"error": "nozzleId is required"}), 400

    plan = NozzleMaintenancePlan(
        nozzle_id=nozzle_id,
        frequency=(data.get("frequency") or "").strip() or None,
        every_n_days=data.get("everyNDays") or data.get("every_n_days"),
        weekday_mask=(data.get("weekdayMask") or "").strip() or None,
        next_due_date=_parse_date_only(data.get("nextDueDate")),
        responsible=(data.get("responsible") or "").strip() or None,
        priority=(data.get("priority") or "").strip() or None,
        status=(data.get("status") or "active").strip() or "active",
        notes=(data.get("notes") or "").strip() or None,
    )
    db.session.add(plan)
    db.session.commit()
    return jsonify(plan.to_dict()), 201


@nozzle_bp.route("/maintenance/plans/<int:plan_id>", methods=["PATCH", "GET"])
def maintenance_plan_detail(plan_id: int):
    plan = NozzleMaintenancePlan.query.get_or_404(plan_id)
    if request.method == "GET":
        return jsonify(plan.to_dict()), 200

    data = request.get_json() or {}
    for field in ["frequency", "weekday_mask", "responsible", "priority", "status", "notes"]:
        if field in data:
            setattr(plan, field, (data.get(field) or "").strip() or None)
    if "everyNDays" in data:
        plan.every_n_days = data.get("everyNDays")
    if "every_n_days" in data:
        plan.every_n_days = data.get("every_n_days")
    if "nextDueDate" in data:
        plan.next_due_date = _parse_date_only(data.get("nextDueDate"))
    if "lastDoneDate" in data:
        plan.last_done_date = _parse_date_only(data.get("lastDoneDate"))

    db.session.commit()
    return jsonify(plan.to_dict()), 200


@nozzle_bp.route("/maintenance/tasks", methods=["GET", "POST"])
def maintenance_tasks():
    if request.method == "GET":
        status = request.args.get("status")
        line = request.args.get("line")
        query = NozzleMaintenanceTask.query
        if status:
            query = query.filter(NozzleMaintenanceTask.status == status)
        if line:
            query = query.join(Nozzle).filter(Nozzle.line == line)
        tasks = (
            query.order_by(
                NozzleMaintenanceTask.due_date.asc().nullslast(),
                NozzleMaintenanceTask.id.desc(),
            )
            .limit(500)
            .all()
        )
        return jsonify([task.to_dict() for task in tasks]), 200

    data = request.get_json() or {}
    nozzle_id = data.get("nozzleId")
    action = (data.get("action") or "").strip()
    if not nozzle_id or not action:
        return jsonify({"error": "nozzleId and action are required"}), 400

    task = NozzleMaintenanceTask(
        plan_id=data.get("planId"),
        nozzle_id=nozzle_id,
        action=action,
        due_date=_parse_date_only(data.get("dueDate")),
        assigned_to=(data.get("assignedTo") or "").strip() or None,
        status=(data.get("status") or "pending").strip() or "pending",
        notes=(data.get("notes") or "").strip() or None,
    )
    db.session.add(task)
    db.session.commit()
    return jsonify(task.to_dict()), 201


def _close_task_and_sync_nozzle(task: NozzleMaintenanceTask, result: str | None, note: str | None = None):
    """When task is completed, sync nozzle status/event."""
    now = datetime.utcnow()
    task.status = "done"
    task.result = result or task.result or "ok"
    task.completed_at = now
    if note:
        task.notes = note

    nozzle = Nozzle.query.get(task.nozzle_id)
    if nozzle:
        from_status = nozzle.status
        if task.result == "ok":
            nozzle.status = "Stock"
            event_action = "maintenance_ok"
        else:
            nozzle.status = "NG"
            event_action = "maintenance_ng"
        event = NozzleEvent(
            nozzle_id=nozzle.id,
            action=event_action,
            from_status=from_status,
            to_status=nozzle.status,
            performed_by=task.assigned_to,
            note=task.notes,
        )
        db.session.add(event)

    if task.plan_id and task.plan:
        task.plan.last_done_date = now
        if task.plan.every_n_days:
            base_date = task.due_date or now
            task.plan.next_due_date = base_date + timedelta(days=int(task.plan.every_n_days))


@nozzle_bp.route("/maintenance/tasks/<int:task_id>", methods=["PATCH", "GET"])
def maintenance_task_detail(task_id: int):
    task = NozzleMaintenanceTask.query.get_or_404(task_id)
    if request.method == "GET":
        return jsonify(task.to_dict()), 200

    data = request.get_json() or {}
    status = (data.get("status") or task.status).strip()
    if "dueDate" in data:
        task.due_date = _parse_date_only(data.get("dueDate"))
    if "assignedTo" in data:
        task.assigned_to = (data.get("assignedTo") or "").strip() or None
    if "notes" in data:
        task.notes = (data.get("notes") or "").strip() or None
    if "result" in data:
        task.result = (data.get("result") or "").strip() or None

    if status in {"done", "completed"} or (task.result and status == task.status):
        _close_task_and_sync_nozzle(task, task.result or data.get("result"), data.get("notes"))
    else:
        task.status = status

    db.session.commit()
    return jsonify(task.to_dict()), 200


@nozzle_bp.route("/summary", methods=["GET"])
@cache.cached(timeout=30, key_prefix="nozzle_summary")
def nozzle_summary():
    """Aggregate nozzle counts by status."""
    return jsonify(nozzle_service.summarize())


@nozzle_bp.route("/health", methods=["GET"])
def nozzle_health():
    try:
        summary = nozzle_service.summarize()
        backlog = sum(count for status, count in summary.items() if status != "Stock")
        latest = (
            Nozzle.query.order_by(Nozzle.updated_at.desc().nullslast())
            .with_entities(Nozzle.updated_at)
            .first()
        )
        report_health_status("nozzle", True, backlog=backlog)
        return jsonify(
            {
                "status": "ok",
                "totals": summary,
                "backlog": backlog,
                "latestUpdate": latest.updated_at.isoformat() if latest and latest.updated_at else None,
            }
        ), 200
    except Exception as error:
        current_app.logger.error("Nozzle health check failed: %s", error)
        report_health_status("nozzle", False)
        return jsonify({"status": "error", "message": str(error)}), 500


@nozzle_bp.route("/dashboard", methods=["GET"])
@cache.cached(timeout=30, query_string=True, key_prefix="nozzle_dashboard")
def nozzle_dashboard():
    limit = request.args.get("limit", type=int) or 50
    try:
        data = nozzle_service.get_dashboard(limit=limit)
        return jsonify(data), 200
    except NozzleServiceError as error:
        current_app.logger.error("Failed to load nozzle dashboard: %s", error)
        return jsonify({"status": "error", "message": str(error)}), 500


@nozzle_bp.route("", methods=["POST"])
def create_nozzle():
    """Create a new nozzle record."""
    data = request.get_json() or {}

    tag_no = (data.get("tagNo") or "").strip()
    nozzle_type = (data.get("nozzleType") or "").strip()
    if not tag_no or not nozzle_type:
        return jsonify({"error": "tagNo and nozzleType are required"}), 400

    register_date = _parse_datetime(data.get("registerDate")) or datetime.utcnow()
    scan_out_date = _parse_datetime(data.get("scanOutDate"))
    status_value = (data.get("status") or "Stock").strip() or "Stock"
    if status_value not in VALID_STATUSES:
        return (
            jsonify(
                {
                    "error": "Invalid status",
                    "allowedStatuses": sorted(VALID_STATUSES),
                }
            ),
            400,
        )

    nozzle = Nozzle(
        tag_no=tag_no,
        nozzle_type=nozzle_type,
        model=(data.get("model") or "").strip() or None,
        line=(data.get("line") or "").strip() or None,
        section=(data.get("section") or "").strip() or None,
        user_issue=(data.get("userIssue") or data.get("requestName") or "").strip() or None,
        register_date=register_date,
        scan_out_date=scan_out_date,
        status=status_value,
        remarks=(data.get("remarks") or "").strip() or None,
        requester_id=(data.get("requesterId") or "").strip() or None,
        request_name=(data.get("requestName") or "").strip() or None,
        nozzle_name=(data.get("nozzleName") or "").strip() or None,
        nozzle_part_no=(data.get("nozzlePartNo") or "").strip() or None,
        qty=data.get("qty") if data.get("qty") is not None else None,
    )

    db.session.add(nozzle)
    try:
        db.session.flush()
    except IntegrityError:
        db.session.rollback()
        return jsonify({"error": "Tag number already exists"}), 409

    event = NozzleEvent(
        nozzle_id=nozzle.id,
        action=data.get("action") or "register",
        from_status=None,
        to_status=nozzle.status,
        performed_by=(data.get("performedBy") or "").strip() or None,
        note=(data.get("remarks") or "").strip() or None,
    )
    db.session.add(event)

    db.session.commit()
    record_audit_log(
        "nozzle",
        "create_nozzle",
        actor_name=data.get("performedBy") or data.get("userIssue"),
        reference=nozzle.tag_no,
        description="Created nozzle record",
        metadata={"status": nozzle.status, "line": nozzle.line},
    )
    return jsonify(_serialize_nozzle(nozzle)), 201


@nozzle_bp.route("/<int:nozzle_id>", methods=["GET"])
def get_nozzle(nozzle_id: int):
    nozzle = Nozzle.query.get_or_404(nozzle_id)
    return jsonify(_serialize_nozzle(nozzle))


@nozzle_bp.route("/<int:nozzle_id>", methods=["PATCH"])
def update_nozzle(nozzle_id: int):
    actor, auth_error = _require_admin_user()
    if auth_error:
        return auth_error

    nozzle = Nozzle.query.get_or_404(nozzle_id)
    data = request.get_json() or {}

    if "tagNo" in data:
        new_tag = (data.get("tagNo") or "").strip()
        if not new_tag:
            return jsonify({"error": "tagNo cannot be empty"}), 400
        exists = Nozzle.query.filter(
            Nozzle.tag_no == new_tag, Nozzle.id != nozzle.id
        ).first()
        if exists:
            return jsonify({"error": "Tag number already exists"}), 409
        nozzle.tag_no = new_tag

    if "nozzleType" in data:
        nozzle.nozzle_type = (data.get("nozzleType") or "").strip() or nozzle.nozzle_type

    if "model" in data:
        nozzle.model = (data.get("model") or "").strip() or None
    if "line" in data:
        nozzle.line = (data.get("line") or "").strip() or None
    if "section" in data:
        nozzle.section = (data.get("section") or "").strip() or None
    if "userIssue" in data:
        nozzle.user_issue = (data.get("userIssue") or "").strip() or None
    if "remarks" in data:
        nozzle.remarks = (data.get("remarks") or "").strip() or None
    if "requesterId" in data:
        nozzle.requester_id = (data.get("requesterId") or "").strip() or None
    if "requestName" in data:
        nozzle.request_name = (data.get("requestName") or "").strip() or None
    if "nozzleName" in data:
        nozzle.nozzle_name = (data.get("nozzleName") or "").strip() or None
    if "nozzlePartNo" in data:
        nozzle.nozzle_part_no = (data.get("nozzlePartNo") or "").strip() or None
    if "qty" in data:
        nozzle.qty = data.get("qty") if data.get("qty") is not None else None
    if "issueDate" in data:
        nozzle.issue_date = _parse_datetime(data.get("issueDate"))
    if "withdrawQty" in data:
        nozzle.withdraw_qty = data.get("withdrawQty") if data.get("withdrawQty") is not None else None
    if "nozzleQrRaw" in data:
        nozzle.nozzle_qr_raw = (data.get("nozzleQrRaw") or "").strip() or None
    if "nozzleModel" in data:
        nozzle.nozzle_model = (data.get("nozzleModel") or "").strip() or None
    if "nozzleLineNo" in data:
        nozzle.nozzle_line_no = (data.get("nozzleLineNo") or "").strip() or None
    if "nozzleNumber" in data:
        nozzle.nozzle_number = (data.get("nozzleNumber") or "").strip() or None
    if "shankNumber" in data:
        nozzle.shank_number = (data.get("shankNumber") or "").strip() or None
    if "adhesiveBatchNo" in data:
        nozzle.adhesive_batch_no = (data.get("adhesiveBatchNo") or "").strip() or None
    if "reason" in data:
        nozzle.reason = (data.get("reason") or "").strip() or None

    if "registerDate" in data:
        parsed_register = _parse_datetime(data.get("registerDate"))
        if parsed_register is None:
            return jsonify({"error": "Invalid registerDate format"}), 400
        nozzle.register_date = parsed_register

    if "scanOutDate" in data:
        parsed_scan_out = _parse_datetime(data.get("scanOutDate"))
        if parsed_scan_out is None and data.get("scanOutDate"):
            return jsonify({"error": "Invalid scanOutDate format"}), 400
        nozzle.scan_out_date = parsed_scan_out

    if "status" in data:
        status_value = (data.get("status") or "").strip()
        if status_value and status_value not in VALID_STATUSES:
            return jsonify({"error": "Invalid status"}), 400
        if status_value:
            nozzle.status = status_value

    db.session.commit()
    record_audit_log(
        "nozzle",
        "update_nozzle",
        actor_name=data.get("performedBy") or data.get("userIssue") or getattr(actor, "name", None) or getattr(actor, "email", None),
        reference=nozzle.tag_no,
        description="Updated nozzle record",
        metadata={"status": nozzle.status},
    )
    return jsonify(_serialize_nozzle(nozzle))


@nozzle_bp.route("/<int:nozzle_id>", methods=["DELETE"])
def delete_nozzle(nozzle_id: int):
    actor, auth_error = _require_admin_user()
    if auth_error:
        return auth_error

    nozzle = Nozzle.query.get_or_404(nozzle_id)
    db.session.delete(nozzle)
    db.session.commit()
    record_audit_log(
        "nozzle",
        "delete_nozzle",
        actor_name=getattr(actor, "name", None) or getattr(actor, "email", None),
        reference=nozzle.tag_no,
        description="Deleted nozzle record",
    )
    return "", 204


@nozzle_bp.route("/<int:nozzle_id>/actions", methods=["POST"])
def apply_nozzle_action(nozzle_id: int):
    nozzle = Nozzle.query.get_or_404(nozzle_id)
    payload = request.get_json() or {}
    action = (payload.get("action") or "").strip()
    performed_by = (payload.get("performedBy") or "").strip() or None
    note = (payload.get("note") or "").strip() or None

    if action not in ALLOWED_ACTIONS:
        return (
            jsonify(
                {
                    "error": "Invalid action",
                    "allowedActions": list(ALLOWED_ACTIONS.keys()),
                }
            ),
            400,
        )

    action_def = ALLOWED_ACTIONS[action]
    current_status = nozzle.status or "Stock"
    if current_status not in action_def["from"]:
        return (
            jsonify(
                {
                    "error": "Action not allowed from current status",
                    "currentStatus": current_status,
                    "allowedFrom": action_def["from"],
                    "action": action,
                }
            ),
            400,
        )

    if action == "balance_stock":
        actor, auth_error = _require_balance_stock_user()
        if auth_error:
            return auth_error
        if not performed_by:
            performed_by = getattr(actor, "name", None) or getattr(actor, "email", None) or performed_by

    if action == "withdraw":
        withdraw_error = _validate_withdraw_payload(payload)
        if withdraw_error:
            return jsonify({"error": withdraw_error}), 400
        withdraw_qty = _coerce_positive_int(payload.get("withdrawQty")) or 1
        available_qty = _resolve_stock_qty(nozzle)
        if withdraw_qty > available_qty:
            return jsonify({"error": f"withdrawQty exceeds current stock ({available_qty})"}), 400

    if action in {"dispose", "wash_ng"} and not note:
        return jsonify({"error": "Reason of dispose is required"}), 400

    next_status = action_def["to"]

    if action == "scan_out":
        scan_out_date = _parse_datetime(payload.get("scanOutDate"))
        nozzle.scan_out_date = scan_out_date or datetime.utcnow()
    elif action == "withdraw":
        withdraw_qty = _coerce_positive_int(payload.get("withdrawQty")) or 1
        available_qty = _resolve_stock_qty(nozzle)
        issue_date = _parse_datetime(payload.get("issueDate")) or datetime.utcnow()

        if available_qty > withdraw_qty:
            remaining_qty = available_qty - withdraw_qty
            original_tag = nozzle.tag_no
            withdrawn_nozzle = Nozzle(
                tag_no=_generate_split_tag(original_tag),
                nozzle_type=nozzle.nozzle_type,
                model=nozzle.model,
                line=nozzle.line,
                section=nozzle.section,
                user_issue=nozzle.user_issue,
                register_date=nozzle.register_date,
                scan_out_date=None,
                status=next_status,
                remarks=nozzle.remarks,
                nozzle_name=nozzle.nozzle_name,
                nozzle_part_no=nozzle.nozzle_part_no,
            )
            _assign_withdraw_fields(withdrawn_nozzle, payload, issue_date, withdraw_qty)
            nozzle.qty = remaining_qty

            db.session.add(withdrawn_nozzle)
            db.session.flush()
            db.session.add(
                NozzleEvent(
                    nozzle_id=nozzle.id,
                    action=action,
                    from_status=current_status,
                    to_status=current_status,
                    performed_by=performed_by,
                    note=f"Withdraw {withdraw_qty} pcs to {withdrawn_nozzle.tag_no}; remaining stock {remaining_qty} pcs",
                )
            )
            db.session.add(
                NozzleEvent(
                    nozzle_id=withdrawn_nozzle.id,
                    action=action,
                    from_status=current_status,
                    to_status=next_status,
                    performed_by=performed_by,
                    note=f"Created from stock {original_tag}",
                )
            )
            db.session.commit()
            cache.delete_many("nozzle_summary", "nozzle_dashboard")
            record_audit_log(
                "nozzle",
                "apply_action",
                actor_name=performed_by,
                reference=original_tag,
                description=f"Nozzle action {action}",
                metadata={
                    "from": current_status,
                    "to": next_status,
                    "remainingQty": remaining_qty,
                    "withdrawQty": withdraw_qty,
                    "withdrawRecordTag": withdrawn_nozzle.tag_no,
                },
            )
            return jsonify(_serialize_nozzle(withdrawn_nozzle))

        _assign_withdraw_fields(nozzle, payload, issue_date, withdraw_qty)
    elif action == "balance_stock":
        balanced_qty = _coerce_positive_int(payload.get("balancedQty"))
        if balanced_qty is None:
            return jsonify({"error": "balancedQty must be an integer greater than 0"}), 400
        if not note:
            return jsonify({"error": "Balance note is required"}), 400
        previous_qty = int(nozzle.qty or 0)
        nozzle.qty = balanced_qty
        note = f"Balance stock qty {previous_qty} -> {balanced_qty} | {note}"
    elif action == "wash_ok":
        if "scanOutDate" in payload:
            parsed_scan_out = _parse_datetime(payload.get("scanOutDate"))
            if parsed_scan_out is None and payload.get("scanOutDate"):
                return jsonify({"error": "Invalid scanOutDate format"}), 400
            nozzle.scan_out_date = parsed_scan_out
        else:
            nozzle.scan_out_date = None

        returned_qty = _resolve_stock_qty(nozzle)
        source_tag = nozzle.tag_no
        merge_target = _find_stock_merge_target(nozzle)
        if merge_target is not None:
            merged_qty = _resolve_stock_qty(merge_target) + returned_qty
            merge_target.qty = merged_qty
            merge_target.scan_out_date = None
            _reassign_nozzle_dependencies(nozzle, merge_target)
            db.session.add(
                NozzleEvent(
                    nozzle_id=merge_target.id,
                    action=action,
                    from_status=current_status,
                    to_status=next_status,
                    performed_by=performed_by,
                    note=note
                    or f"Merged {returned_qty} pcs from {source_tag} back into stock {merge_target.tag_no}; total stock {merged_qty} pcs",
                )
            )
            db.session.delete(nozzle)
            db.session.commit()
            cache.delete_many("nozzle_summary", "nozzle_dashboard")
            record_audit_log(
                "nozzle",
                "apply_action",
                actor_name=performed_by,
                reference=merge_target.tag_no,
                description=f"Nozzle action {action}",
                metadata={
                    "from": current_status,
                    "to": next_status,
                    "mergedFrom": source_tag,
                    "mergedInto": merge_target.tag_no,
                    "mergedQty": returned_qty,
                    "totalQty": merged_qty,
                },
            )
            return jsonify(_serialize_nozzle(merge_target))

        _restore_base_stock_tag(nozzle)
    elif action in {"start_using", "to_cleaning", "return_for_wash", "wash_ng", "dispose"}:
        if "scanOutDate" in payload:
            parsed_scan_out = _parse_datetime(payload.get("scanOutDate"))
            if parsed_scan_out is None and payload.get("scanOutDate"):
                return jsonify({"error": "Invalid scanOutDate format"}), 400
            nozzle.scan_out_date = parsed_scan_out
        elif action != "wash_ng":
            nozzle.scan_out_date = None

    previous_status = nozzle.status
    nozzle.status = next_status

    event = NozzleEvent(
        nozzle_id=nozzle.id,
        action=action,
        from_status=previous_status,
        to_status=next_status,
        performed_by=performed_by,
        note=note,
    )
    db.session.add(event)
    db.session.commit()
    cache.delete_many("nozzle_summary", "nozzle_dashboard")
    record_audit_log(
        "nozzle",
        "apply_action",
        actor_name=performed_by,
        reference=nozzle.tag_no,
        description=f"Nozzle action {action}",
        metadata={"from": previous_status, "to": next_status},
    )

    return jsonify(_serialize_nozzle(nozzle))
