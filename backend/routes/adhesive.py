from __future__ import annotations

from datetime import datetime

import jwt
from flask import Blueprint, jsonify, request, current_app
from flask_login import current_user
from sqlalchemy import or_, update

from extensions import db
from models import (
    AdhesiveUsage,
    AdhesiveNozzleRecord,
    AdhesiveDeposit,
    AdhesiveFreezerStock,
    AdhesiveMasterOption,
    Notification,
    User,
)
from utils.audit import record_audit_log
from modules.adhesive import AdhesiveService, AdhesiveServiceError
from observability import report_health_status

adhesive_bp = Blueprint("adhesive", __name__)
adhesive_service = AdhesiveService()

MASTER_OPTION_TYPE_MAP = {
    "freezer": "freezerNo",
    "freezerno": "freezerNo",
    "freezer_no": "freezerNo",
    "adhesivetype": "adhesiveType",
    "adhesive_type": "adhesiveType",
    "type": "adhesiveType",
}
MASTER_OPTION_ALLOWED_TYPES = {"freezerNo", "adhesiveType"}
ADHESIVE_CC_BY_TYPE = {
    "Ablestik 2030SC-1.5g": "Gray",
    "Ablestik 2030SC-13.5g": "Gray",
    "Ablestik 2035SC-1B1-3g": "Red",
    "Ablestik 2035SC-1B1-5g": "Red",
    "Worldrock 8775HD6-3g": "Clear",
    "Worldrock 87756D20S-14g": "Clear",
}


def _clean_text(value):
    if value is None:
        return None
    value = str(value).strip()
    return value or None


def _normalize_master_option_type(value):
    text = _clean_text(value)
    if not text:
        return None
    compact = text.replace(" ", "")
    lowered = compact.lower()
    if lowered in MASTER_OPTION_TYPE_MAP:
        return MASTER_OPTION_TYPE_MAP[lowered]
    if compact in MASTER_OPTION_ALLOWED_TYPES:
        return compact
    return None


def _infer_adhesive_cc(adhesive_type):
    text = _clean_text(adhesive_type)
    if not text:
        return None
    return ADHESIVE_CC_BY_TYPE.get(text)


def _resolve_request_user():
    auth_header = request.headers.get("Authorization", "")
    if auth_header.startswith("Bearer "):
        token = auth_header.split("Bearer ", 1)[1].strip()
        try:
            decoded = jwt.decode(token, current_app.config["SECRET_KEY"], algorithms=["HS256"])
            user_id = decoded.get("user_id")
            if user_id:
                user = User.query.get(user_id)
                if user:
                    return user
        except (jwt.ExpiredSignatureError, jwt.InvalidTokenError):
            return None

    if getattr(current_user, "is_authenticated", False):
        return current_user

    return None


def _require_admin_user():
    actor = _resolve_request_user()
    if actor is None:
        return None, (jsonify({"error": "Authentication required"}), 401)
    if str(getattr(actor, "role", "") or "").strip().lower() != "admin":
        return None, (jsonify({"error": "Access denied"}), 403)
    return actor, None


def _derive_usage_status(usage: AdhesiveUsage) -> str:
    if usage.dispose_datetime:
        return "Dispose"
    if usage.use_datetime:
        return "Using"
    if usage.issue_datetime:
        return "Ready"
    return "Draft"


def _list_master_options(option_type: str | None = None):
    query = AdhesiveMasterOption.query.filter(AdhesiveMasterOption.is_active.is_(True))
    if option_type:
        query = query.filter(AdhesiveMasterOption.option_type == option_type)
    records = query.all()

    def _sort_key(record: AdhesiveMasterOption):
        option_type_value = str(record.option_type or "")
        raw_value = str(record.value or "").strip()
        lowered_value = raw_value.lower()

        if option_type_value == "freezerNo" and raw_value.isdigit():
            return (option_type_value, 0, int(raw_value), lowered_value)
        if option_type_value == "freezerNo":
            return (option_type_value, 1, lowered_value, lowered_value)

        sort_order = record.sort_order if record.sort_order is not None else 0
        return (option_type_value, sort_order, lowered_value, lowered_value)

    return sorted(records, key=_sort_key)


def _sort_master_option_items(items: list[dict]) -> list[dict]:
    def _sort_key(item: dict):
        option_type_value = str(item.get("type") or item.get("optionType") or "")
        raw_value = str(item.get("value") or "").strip()
        lowered_value = raw_value.lower()

        if option_type_value == "freezerNo" and raw_value.isdigit():
            return (option_type_value, 0, int(raw_value), lowered_value)
        if option_type_value == "freezerNo":
            return (option_type_value, 1, lowered_value, lowered_value)

        sort_order = item.get("sortOrder")
        if sort_order is None:
            sort_order = 0
        return (option_type_value, sort_order, lowered_value, lowered_value)

    return sorted(items, key=_sort_key)


def _merge_stock_freezer_options(items: list[dict]) -> list[dict]:
    seen = {str(item.get("value") or "").strip().lower() for item in items}
    stock_freezers = (
        db.session.query(AdhesiveFreezerStock.freezer_no)
        .filter(
            AdhesiveFreezerStock.freezer_no.is_not(None),
            AdhesiveFreezerStock.qty_available > 0,
        )
        .distinct()
        .all()
    )

    merged = list(items)
    for freezer_no, in stock_freezers:
        if freezer_no is None:
            continue
        value = str(freezer_no).strip()
        if not value or value.lower() in seen:
            continue
        seen.add(value.lower())
        merged.append(
            {
                "id": None,
                "type": "freezerNo",
                "optionType": "freezerNo",
                "value": value,
                "label": value,
                "sortOrder": 0,
                "isActive": True,
                "source": "stock",
            }
        )

    return _sort_master_option_items(merged)


def _parse_nozzle_qr_payload(payload: dict):
    parsed = payload.get("nozzleQrParsed") or payload.get("nozzle_qr_parsed") or {}
    if not isinstance(parsed, dict):
        parsed = {}
    return {
        "nozzle_qr_raw": _clean_text(
            payload.get("nozzleQrRaw")
            or payload.get("nozzleQrCode")
            or payload.get("nozzle_qr_raw")
            or payload.get("nozzle_qr_code")
        ),
        "nozzle_model": _clean_text(
            parsed.get("model")
            or parsed.get("nozzleModel")
            or payload.get("nozzleModel")
            or payload.get("nozzle_model")
        ),
        "nozzle_line_no": _clean_text(
            parsed.get("lineNo")
            or parsed.get("line")
            or parsed.get("nozzleLineNo")
            or payload.get("nozzleLineNo")
            or payload.get("nozzle_line_no")
        ),
        "nozzle_number": _clean_text(
            parsed.get("nozzleNumber")
            or parsed.get("nozzleNo")
            or parsed.get("nozzle")
            or payload.get("nozzleNumber")
            or payload.get("nozzleNo")
            or payload.get("nozzle_number")
        ),
        "shank_number": _clean_text(
            parsed.get("shankNumber")
            or parsed.get("shankNo")
            or payload.get("shankNumber")
            or payload.get("shankNo")
            or payload.get("shank_number")
        ),
    }


def _replace_nozzle_records(usage: AdhesiveUsage, payload: dict, *, allow_empty=False):
    nozzles = payload.get("nozzles") or payload.get("nozzleRecords") or payload.get("nozzle_records") or []
    if not isinstance(nozzles, list):
        nozzles = []
    if not nozzles and not allow_empty:
        return

    usage.nozzle_records.clear()
    for index, nozzle in enumerate(nozzles, start=1):
        nozzle = nozzle or {}
        lot = nozzle.get("lot") or nozzle.get("lotNo") or nozzle.get("lot_no")
        nozzle_no = nozzle.get("nozzle") or nozzle.get("nozzleNo") or nozzle.get("nozzle_no")
        if not lot and not nozzle_no:
            continue
        slot = nozzle.get("slot") or index
        usage.nozzle_records.append(
            AdhesiveNozzleRecord(
                usage_id=usage.id,
                slot=int(slot),
                lot=lot,
                nozzle=nozzle_no,
            )
        )


def _find_usage_for_update(usage_id=None, record_id=None):
    usage = None
    if usage_id is not None:
        usage = AdhesiveUsage.query.get(usage_id)
    if usage is None and record_id:
        usage = AdhesiveUsage.query.filter_by(record_id=record_id).first()
    return usage


def _update_usage_common_fields(usage: AdhesiveUsage, payload: dict):
    for attr, keys in (
        ("operator_id", ("operatorId", "operator_id")),
        ("operator_name", ("operatorName", "operator_name")),
        ("line_no", ("lineNo", "line_no")),
        ("model_no", ("modelNo", "model_no", "model")),
        ("remark", ("remark",)),
    ):
        for key in keys:
            if key in payload:
                setattr(usage, attr, payload.get(key))
                break


def _validate_usage_transition(usage: AdhesiveUsage, next_step: str):
    status = _derive_usage_status(usage)
    step = str(next_step).strip().lower()
    if step == "using":
        if status == "Dispose":
            return False, "Cannot mark Using after record is already Dispose"
        if not usage.issue_datetime:
            return False, "Issue date & time is required before Using"
    if step == "dispose":
        if not usage.use_datetime:
            return False, "Use date & time must be stamped before Dispose"
    return True, None


@adhesive_bp.errorhandler(AdhesiveServiceError)
def handle_adhesive_service_error(error: AdhesiveServiceError):
    return (
        jsonify({"status": "error", "message": str(error)}),
        getattr(error, "status_code", 500),
    )


@adhesive_bp.route("/records", methods=["POST"])
def create_record():
    payload = request.get_json() or {}

    record_id = payload.get("recordId") or payload.get("record_id") or adhesive_service.generate_record_id()
    existing = AdhesiveUsage.query.filter_by(record_id=record_id).first()
    if existing:
        return jsonify({"error": "Record ID already exists", "recordId": record_id}), 409

    freezer_no_raw = payload.get("freezerNo") or payload.get("freezer_no")
    freezer_no = None
    if freezer_no_raw not in (None, ""):
        try:
            freezer_no = int(freezer_no_raw)
        except (TypeError, ValueError):
            return jsonify({"error": "Freezer number must be a valid integer"}), 400

    stock_id_raw = payload.get("stockId") or payload.get("stock_id")
    stock_id = None
    if stock_id_raw not in (None, ""):
        try:
            stock_id = int(stock_id_raw)
        except (TypeError, ValueError):
            return jsonify({"error": "Stock ID must be a valid integer"}), 400
    batch_no = _clean_text(payload.get("batchNo") or payload.get("batch_no"))
    adhesive_type = _clean_text(payload.get("adhesiveType") or payload.get("adhesive_type"))
    adhesive_cc = _clean_text(payload.get("adhesiveCc") or payload.get("adhesive_cc")) or _infer_adhesive_cc(
        adhesive_type
    )
    model_no = _clean_text(payload.get("modelNo") or payload.get("model_no") or payload.get("model"))
    reason = _clean_text(payload.get("reason") or payload.get("withdrawReason") or payload.get("withdraw_reason"))
    nozzle_qr_payload = _parse_nozzle_qr_payload(payload)

    try:
        withdraw_qty_raw = payload.get("withdrawQty") or payload.get("withdraw_qty")
        withdraw_qty = int(withdraw_qty_raw) if withdraw_qty_raw not in (None, "") else None
    except (ValueError, TypeError):
        return jsonify({"error": "Withdraw quantity must be a number"}), 400

    try:
        issue_datetime = adhesive_service.parse_datetime(
            payload.get("issueDatetime") or payload.get("issue_datetime"), "issueDatetime"
        )
        expire_datetime = adhesive_service.parse_datetime(
            payload.get("expireDatetime") or payload.get("expire_datetime"), "expireDatetime"
        )
        use_datetime = adhesive_service.parse_datetime(
            payload.get("useDatetime") or payload.get("use_datetime"), "useDatetime"
        )
        dispose_datetime = adhesive_service.parse_datetime(
            payload.get("disposeDatetime") or payload.get("dispose_datetime"), "disposeDatetime"
        )
    except AdhesiveServiceError as err:
        return jsonify({"error": str(err)}), getattr(err, "status_code", 400)

    if not issue_datetime:
        issue_datetime = datetime.utcnow()

    if not reason:
        return jsonify({"error": "Reason is required"}), 400

    stock = None
    if stock_id:
        stock = AdhesiveFreezerStock.query.get(stock_id)
        if not stock:
            return jsonify({"error": "Selected stock batch not found"}), 404
    elif freezer_no is not None and batch_no:
        stock_query = AdhesiveFreezerStock.query.filter_by(
            freezer_no=freezer_no,
            batch_no=batch_no,
        )
        if adhesive_type:
            stock_query = stock_query.filter_by(adhesive_type=adhesive_type)
        if adhesive_cc:
            stock = (
                stock_query.filter_by(adhesive_cc=adhesive_cc)
                .order_by(AdhesiveFreezerStock.expire_datetime.asc())
                .first()
            )
            if not stock:
                stock = (
                    stock_query.filter(
                        or_(
                            AdhesiveFreezerStock.adhesive_cc.is_(None),
                            AdhesiveFreezerStock.adhesive_cc == "",
                        )
                    )
                    .order_by(AdhesiveFreezerStock.expire_datetime.asc())
                    .first()
                )
                if stock:
                    stock.adhesive_cc = adhesive_cc
        else:
            stock = stock_query.order_by(AdhesiveFreezerStock.expire_datetime.asc()).first()
        if not stock:
            return jsonify({"error": "Stock batch not found for selected freezer"}), 404

    if stock:
        if withdraw_qty is None or withdraw_qty <= 0:
            return jsonify({"error": "Withdraw quantity must be greater than 0"}), 400
        # Atomic update to prevent race when multiple users withdraw from same batch
        stmt = (
            update(AdhesiveFreezerStock)
            .where(
                AdhesiveFreezerStock.id == stock.id,
                AdhesiveFreezerStock.qty_available >= withdraw_qty,
            )
            .values(qty_available=AdhesiveFreezerStock.qty_available - withdraw_qty)
        )
        result = db.session.execute(stmt)
        if result.rowcount == 0:
            db.session.refresh(stock)
            available_qty = stock.qty_available or 0
            return jsonify(
                {
                    "error": "Withdraw quantity exceeds available stock",
                    "availableQty": available_qty,
                }
            ), 400

    resolved_freezer_no = freezer_no if freezer_no is not None else (stock.freezer_no if stock else None)
    resolved_adhesive_type = adhesive_type or (stock.adhesive_type if stock else None)
    resolved_batch_no = batch_no or (stock.batch_no if stock else None)
    resolved_adhesive_cc = adhesive_cc or (stock.adhesive_cc if stock else None)
    if expire_datetime is None and stock and stock.expire_datetime:
        expire_datetime = stock.expire_datetime

    usage = AdhesiveUsage(
        record_id=record_id,
        operator_id=payload.get("operatorId") or payload.get("operator_id"),
        operator_name=payload.get("operatorName") or payload.get("operator_name"),
        line_no=payload.get("lineNo") or payload.get("line_no"),
        model_no=model_no,
        freezer_no=resolved_freezer_no,
        adhesive_type=resolved_adhesive_type,
        adhesive_cc=resolved_adhesive_cc,
        batch_no=resolved_batch_no,
        stock_id=stock.id if stock else None,
        withdraw_qty=withdraw_qty,
        reason=reason,
        issue_datetime=issue_datetime,
        expire_datetime=expire_datetime,
        use_datetime=use_datetime,
        dispose_datetime=dispose_datetime,
        nozzle_qr_raw=nozzle_qr_payload["nozzle_qr_raw"],
        nozzle_model=nozzle_qr_payload["nozzle_model"],
        nozzle_line_no=nozzle_qr_payload["nozzle_line_no"],
        nozzle_number=nozzle_qr_payload["nozzle_number"],
        shank_number=nozzle_qr_payload["shank_number"],
        remark=payload.get("remark"),
    )
    db.session.add(usage)
    db.session.flush()

    _replace_nozzle_records(usage, payload)

    db.session.commit()
    record_audit_log(
        "adhesive",
        "create_usage",
        actor_name=usage.operator_name,
        reference=usage.record_id,
        description="Created adhesive usage record",
        metadata={
            "line": usage.line_no,
            "adhesiveType": usage.adhesive_type,
            "withdrawQty": usage.withdraw_qty,
            "reason": usage.reason,
            "freezerNo": usage.freezer_no,
            "stockId": usage.stock_id,
            "status": _derive_usage_status(usage),
        },
    )

    return jsonify(usage.to_dict()), 201


@adhesive_bp.route("/deposits", methods=["POST"])
def create_deposit():
    payload = request.get_json() or {}

    record_id = payload.get("recordId") or payload.get("record_id") or adhesive_service.generate_deposit_record_id()
    existing = AdhesiveDeposit.query.filter_by(record_id=record_id).first()
    if existing:
        return jsonify({"error": "Record ID already exists", "recordId": record_id}), 409

    freezer_no_raw = payload.get("freezerNo") or payload.get("freezer_no")
    if freezer_no_raw in (None, ""):
        return jsonify({"error": "Freezer number is required"}), 400
    try:
        freezer_no = int(freezer_no_raw)
    except (TypeError, ValueError):
        return jsonify({"error": "Freezer number must be a valid integer"}), 400

    adhesive_type = _clean_text(payload.get("adhesiveType") or payload.get("adhesive_type"))
    batch_no = _clean_text(payload.get("batchNo") or payload.get("batch_no"))
    adhesive_cc = _clean_text(payload.get("adhesiveCc") or payload.get("adhesive_cc")) or _infer_adhesive_cc(
        adhesive_type
    )
    viscosity = _clean_text(payload.get("viscosity"))

    if not adhesive_type:
        return jsonify({"error": "Adhesive type is required"}), 400
    if not batch_no:
        return jsonify({"error": "Batch number is required"}), 400

    try:
        qty_raw = payload.get("qty") or payload.get("depositQty") or payload.get("deposit_qty")
        qty = int(qty_raw) if qty_raw not in (None, "") else None
    except (ValueError, TypeError):
        return jsonify({"error": "Deposit quantity must be a number"}), 400

    if qty is None or qty <= 0:
        return jsonify({"error": "Deposit quantity must be greater than 0"}), 400

    try:
        received_datetime = adhesive_service.parse_datetime(
            payload.get("receivedDatetime") or payload.get("received_datetime"), "receivedDatetime"
        )
        expire_datetime = adhesive_service.parse_datetime(
            payload.get("expireDatetime") or payload.get("expire_datetime"), "expireDatetime"
        )
    except AdhesiveServiceError as err:
        return jsonify({"error": str(err)}), getattr(err, "status_code", 400)

    if not expire_datetime:
        return jsonify({"error": "Expire date & time is required"}), 400
    if not received_datetime:
        received_datetime = datetime.utcnow()

    stock_query = AdhesiveFreezerStock.query.filter_by(
        freezer_no=freezer_no,
        adhesive_type=adhesive_type,
        batch_no=batch_no,
        viscosity=viscosity,
        expire_datetime=expire_datetime,
    )
    stock = stock_query.filter_by(adhesive_cc=adhesive_cc).order_by(AdhesiveFreezerStock.expire_datetime.asc()).first()

    if not stock and adhesive_cc:
        stock = (
            stock_query.filter(
                or_(
                    AdhesiveFreezerStock.adhesive_cc.is_(None),
                    AdhesiveFreezerStock.adhesive_cc == "",
                )
            )
            .order_by(AdhesiveFreezerStock.expire_datetime.asc())
            .first()
        )
        if stock:
            stock.adhesive_cc = adhesive_cc

    if not stock:
        stock = AdhesiveFreezerStock(
            freezer_no=freezer_no,
            adhesive_type=adhesive_type,
            batch_no=batch_no,
            adhesive_cc=adhesive_cc,
            viscosity=viscosity,
            expire_datetime=expire_datetime,
            qty_available=0,
            last_received_datetime=received_datetime or datetime.utcnow(),
        )
        db.session.add(stock)
        db.session.flush()
    else:
        # Lock row for concurrent deposit updates
        stock = (
            AdhesiveFreezerStock.query.filter_by(id=stock.id)
            .with_for_update()
            .first()
        )
        if not stock:
            return jsonify({"error": "Stock batch not found"}), 404

    stock.qty_available = (stock.qty_available or 0) + qty
    if received_datetime:
        stock.last_received_datetime = received_datetime

    deposit = AdhesiveDeposit(
        record_id=record_id,
        freezer_no=freezer_no,
        operator_id=payload.get("operatorId") or payload.get("operator_id"),
        operator_name=payload.get("operatorName") or payload.get("operator_name"),
        adhesive_type=adhesive_type,
        batch_no=batch_no,
        adhesive_cc=adhesive_cc,
        viscosity=viscosity,
        qty=qty,
        barcode=payload.get("barcode"),
        received_datetime=received_datetime,
        expire_datetime=expire_datetime,
        remark=payload.get("remark"),
        stock_id=stock.id,
    )
    db.session.add(deposit)
    db.session.commit()

    record_audit_log(
        "adhesive",
        "deposit_stock",
        actor_name=deposit.operator_name,
        reference=deposit.record_id,
        description="Created adhesive deposit record",
        metadata={
            "freezerNo": deposit.freezer_no,
            "adhesiveType": deposit.adhesive_type,
            "batchNo": deposit.batch_no,
            "qty": deposit.qty,
        },
    )

    return jsonify(deposit.to_dict()), 201


@adhesive_bp.route("/deposits", methods=["GET"])
def list_deposits():
    start = request.args.get("startDate") or request.args.get("start")
    end = request.args.get("endDate") or request.args.get("end")
    freezer = request.args.get("freezer") or request.args.get("freezerNo")

    query = AdhesiveDeposit.query
    if freezer not in (None, ""):
        try:
            freezer_no = int(freezer)
        except (TypeError, ValueError):
            return jsonify({"error": "Freezer number must be a valid integer"}), 400
        query = query.filter(AdhesiveDeposit.freezer_no == freezer_no)

    if start:
        start_dt = adhesive_service.parse_date(start)
        if start_dt:
            query = query.filter(AdhesiveDeposit.received_datetime >= start_dt)
    if end:
        end_dt = adhesive_service.parse_date(end, default_to_end=True)
        if end_dt:
            query = query.filter(AdhesiveDeposit.received_datetime < end_dt)

    records = query.order_by(AdhesiveDeposit.received_datetime.desc().nullslast()).all()
    return jsonify([record.to_dict() for record in records]), 200


@adhesive_bp.route("/stock", methods=["GET"])
def list_stock():
    freezer = request.args.get("freezer") or request.args.get("freezerNo")
    include_zero = request.args.get("includeZero") or request.args.get("include_zero")
    include_zero_flag = str(include_zero or "").strip().lower() in {"1", "true", "yes", "on"}

    freezer_no = None
    if freezer not in (None, ""):
        try:
            freezer_no = int(freezer)
        except (TypeError, ValueError):
            return jsonify({"error": "Freezer number must be a valid integer"}), 400

    records = adhesive_service.list_stock(freezer_no=freezer_no, include_zero=include_zero_flag)
    return jsonify([record.to_dict() for record in records]), 200


@adhesive_bp.route("/master-options", methods=["GET"])
def list_master_options():
    option_type = _normalize_master_option_type(
        request.args.get("type") or request.args.get("optionType") or request.args.get("option_type")
    )
    if (
        request.args.get("type") is not None
        or request.args.get("optionType") is not None
        or request.args.get("option_type") is not None
    ) and not option_type:
        return jsonify({"error": "Unsupported master option type"}), 400

    records = _list_master_options(option_type=option_type)
    items = [record.to_dict() for record in records]
    if option_type in (None, "freezerNo"):
        items = _merge_stock_freezer_options(items)
    if option_type:
        return jsonify(items), 200

    grouped = {"freezerNo": [], "adhesiveType": []}
    for item in items:
        grouped.setdefault(item["type"], []).append(item)
    return jsonify(grouped), 200


@adhesive_bp.route("/master-options", methods=["POST"])
def create_master_option():
    _, error_response = _require_admin_user()
    if error_response:
        return error_response

    payload = request.get_json() or {}
    option_type = _normalize_master_option_type(
        payload.get("type") or payload.get("optionType") or payload.get("option_type")
    )
    if not option_type:
        return jsonify({"error": "Unsupported master option type"}), 400

    value = _clean_text(payload.get("value"))
    label = _clean_text(payload.get("label"))
    if not value:
        return jsonify({"error": "Value is required"}), 400

    if option_type == "freezerNo" and not str(value).isdigit():
        return jsonify({"error": "Freezer number must be numeric"}), 400

    sort_order_raw = payload.get("sortOrder") or payload.get("sort_order")
    sort_order = 0
    if sort_order_raw not in (None, ""):
        try:
            sort_order = int(sort_order_raw)
        except (TypeError, ValueError):
            return jsonify({"error": "sortOrder must be an integer"}), 400

    existing = AdhesiveMasterOption.query.filter_by(option_type=option_type, value=value).first()
    if existing:
        existing.is_active = True
        if label is not None:
            existing.label = label
        if sort_order_raw not in (None, ""):
            existing.sort_order = sort_order
        db.session.commit()
        return jsonify({"item": existing.to_dict(), "created": False}), 200

    item = AdhesiveMasterOption(
        option_type=option_type,
        value=value,
        label=label or value,
        sort_order=sort_order,
        is_active=True,
    )
    db.session.add(item)
    db.session.commit()
    record_audit_log(
        "adhesive",
        "create_master_option",
        reference=f"{option_type}:{value}",
        description="Created adhesive master dropdown option",
        metadata={"type": option_type, "value": value},
    )
    return jsonify({"item": item.to_dict(), "created": True}), 201


@adhesive_bp.route("/master-options", methods=["DELETE"])
def delete_master_option():
    _, error_response = _require_admin_user()
    if error_response:
        return error_response

    payload = request.get_json(silent=True) or {}
    option_type = _normalize_master_option_type(
        payload.get("type")
        or payload.get("optionType")
        or payload.get("option_type")
        or request.args.get("type")
        or request.args.get("optionType")
        or request.args.get("option_type")
    )
    value = _clean_text(payload.get("value") or request.args.get("value"))
    option_id = payload.get("id") or request.args.get("id")

    item = None
    if option_id not in (None, ""):
        try:
            item = AdhesiveMasterOption.query.get(int(option_id))
        except (TypeError, ValueError):
            return jsonify({"error": "id must be an integer"}), 400
    elif option_type and value:
        item = AdhesiveMasterOption.query.filter_by(option_type=option_type, value=value).first()
    else:
        return jsonify({"error": "Provide id or type + value to delete"}), 400

    if item is None:
        return jsonify({"error": "Master option not found"}), 404

    if item.option_type == "freezerNo":
        freezer_value = str(item.value or "").strip()
        if freezer_value.isdigit():
            has_stock = (
                AdhesiveFreezerStock.query.filter(
                    AdhesiveFreezerStock.freezer_no == int(freezer_value),
                    AdhesiveFreezerStock.qty_available > 0,
                ).first()
                is not None
            )
            if has_stock:
                return (
                    jsonify(
                        {
                            "error": (
                                f"Cannot delete Freezer no. {freezer_value} because stock is still available. "
                                "Please withdraw/use/dispose or move the stock first."
                            )
                        }
                    ),
                    409,
                )

    deleted_payload = item.to_dict()
    db.session.delete(item)
    db.session.commit()
    record_audit_log(
        "adhesive",
        "delete_master_option",
        reference=f"{deleted_payload.get('type')}:{deleted_payload.get('value')}",
        description="Deleted adhesive master dropdown option",
        metadata={"id": deleted_payload.get("id"), "type": deleted_payload.get("type")},
    )
    return jsonify({"deleted": True, "item": deleted_payload}), 200


@adhesive_bp.route("/records", methods=["GET"])
def list_records():
    start = request.args.get("startDate") or request.args.get("start")
    end = request.args.get("endDate") or request.args.get("end")
    line = request.args.get("line") or request.args.get("lineNo")
    adhesive_type = request.args.get("adhesiveType") or request.args.get("adhesive_type")
    status = request.args.get("status")
    record_id = request.args.get("recordId") or request.args.get("record_id")
    batch_no = request.args.get("batchNo") or request.args.get("batch_no")
    withdraw_date = request.args.get("withdrawDate") or request.args.get("issueDate") or request.args.get("issue_date")
    use_date = request.args.get("usingDate") or request.args.get("useDate") or request.args.get("use_date")
    dispose_date = request.args.get("disposeDate") or request.args.get("dispose_date")
    limit = request.args.get("limit", type=int)

    try:
        records = adhesive_service.list_records(
            start=start,
            end=end,
            line=line,
            adhesive_type=adhesive_type,
            status=status,
            record_id=record_id,
            batch_no=batch_no,
            withdraw_date=withdraw_date,
            use_date=use_date,
            dispose_date=dispose_date,
            limit=limit,
        )
    except AdhesiveServiceError as error:
        return jsonify({"error": str(error)}), getattr(error, "status_code", 400)

    return jsonify([record.to_dict() for record in records]), 200


@adhesive_bp.route("/records/expiring-soon", methods=["GET"])
def list_expiring_soon():
    """List adhesive usage records expiring within the next N hours (Alert before expire time)."""
    hours_raw = request.args.get("hours") or request.args.get("hoursUntilExpiry")
    limit_raw = request.args.get("limit")
    try:
        hours = int(hours_raw) if hours_raw not in (None, "") else 24
        hours = max(1, min(hours, 168))
    except (TypeError, ValueError):
        hours = 24
    try:
        limit = int(limit_raw) if limit_raw not in (None, "") else 50
        limit = max(1, min(limit, 100))
    except (TypeError, ValueError):
        limit = 50
    records = adhesive_service.list_expiring_soon(hours=hours, limit=limit)
    return jsonify([r.to_dict() for r in records]), 200


def _patch_usage_lifecycle(step: str, usage_id=None, record_id=None):
    payload = request.get_json() or {}
    usage = _find_usage_for_update(usage_id=usage_id, record_id=record_id)
    if usage is None:
        return jsonify({"error": "Record not found"}), 404

    step_key = str(step or "").strip().lower()
    is_valid_transition, transition_error = _validate_usage_transition(usage, step_key)
    if not is_valid_transition:
        return jsonify({"error": transition_error}), 400

    _update_usage_common_fields(usage, payload)

    nozzle_qr_payload = _parse_nozzle_qr_payload(payload)
    for field_name, field_value in nozzle_qr_payload.items():
        if field_value is not None:
            setattr(usage, field_name, field_value)

    try:
        if step_key == "using":
            explicit_use = payload.get("useDatetime") or payload.get("use_datetime")
            use_datetime = adhesive_service.parse_datetime(explicit_use, "useDatetime")
            if not use_datetime:
                use_datetime = datetime.utcnow()
            if usage.issue_datetime and use_datetime < usage.issue_datetime:
                return jsonify({"error": "Use Date & Time must be after Issue Date & Time"}), 400
            usage.use_datetime = use_datetime
            if "nozzles" in payload or "nozzleRecords" in payload or "nozzle_records" in payload:
                _replace_nozzle_records(usage, payload, allow_empty=True)
            action_name = "update_usage_using"
            description = "Stamped adhesive usage using time"
        elif step_key == "dispose":
            explicit_dispose = payload.get("disposeDatetime") or payload.get("dispose_datetime")
            dispose_datetime = adhesive_service.parse_datetime(explicit_dispose, "disposeDatetime")
            if not dispose_datetime:
                dispose_datetime = datetime.utcnow()
            if usage.use_datetime and dispose_datetime < usage.use_datetime:
                return jsonify({"error": "Dispose Date & Time must be after Use Date & Time"}), 400
            if usage.issue_datetime and not usage.use_datetime and dispose_datetime < usage.issue_datetime:
                return jsonify({"error": "Dispose Date & Time must be after Issue Date & Time"}), 400
            usage.dispose_datetime = dispose_datetime
            action_name = "update_usage_dispose"
            description = "Stamped adhesive usage dispose time"
        else:
            return jsonify({"error": "Unsupported lifecycle step"}), 400
    except AdhesiveServiceError as error:
        return jsonify({"error": str(error)}), getattr(error, "status_code", 400)

    db.session.commit()
    record_audit_log(
        "adhesive",
        action_name,
        actor_name=usage.operator_name,
        reference=usage.record_id,
        description=description,
        metadata={
            "id": usage.id,
            "status": _derive_usage_status(usage),
            "line": usage.line_no,
            "adhesiveType": usage.adhesive_type,
        },
    )
    return jsonify(usage.to_dict()), 200


@adhesive_bp.route("/records/<int:usage_id>/using", methods=["PATCH"])
def patch_record_using_by_id(usage_id: int):
    return _patch_usage_lifecycle("using", usage_id=usage_id)


@adhesive_bp.route("/records/<int:usage_id>/dispose", methods=["PATCH"])
def patch_record_dispose_by_id(usage_id: int):
    return _patch_usage_lifecycle("dispose", usage_id=usage_id)


@adhesive_bp.route("/records/by-record-id/<string:record_id>/using", methods=["PATCH"])
def patch_record_using_by_record_id(record_id: str):
    return _patch_usage_lifecycle("using", record_id=record_id)


@adhesive_bp.route("/records/by-record-id/<string:record_id>/dispose", methods=["PATCH"])
def patch_record_dispose_by_record_id(record_id: str):
    return _patch_usage_lifecycle("dispose", record_id=record_id)


@adhesive_bp.route("/records/summary", methods=["GET"])
def records_summary():
    summary = adhesive_service.summary()
    return jsonify(summary), 200


@adhesive_bp.route("/dashboard", methods=["GET"])
def adhesive_dashboard():
    start = request.args.get("start")
    end = request.args.get("end")
    line = request.args.get("line")
    limit = request.args.get("limit", type=int) or 50
    try:
        data = adhesive_service.get_dashboard(start=start, end=end, line=line, limit=limit)
        return jsonify(data), 200
    except AdhesiveServiceError as error:
        return jsonify({"status": "error", "message": str(error)}), getattr(error, "status_code", 500)


@adhesive_bp.route("/health", methods=["GET"])
def adhesive_health():
    try:
        total = AdhesiveUsage.query.count()
        backlog = AdhesiveUsage.query.filter(AdhesiveUsage.dispose_datetime.is_(None)).count()
        latest = (
            AdhesiveUsage.query.order_by(AdhesiveUsage.updated_at.desc().nullslast())
            .with_entities(AdhesiveUsage.updated_at)
            .first()
        )
        report_health_status("adhesive", True, backlog=backlog)
        return jsonify(
            {
                "status": "ok",
                "records": total,
                "backlog": backlog,
                "latestUpdate": latest.updated_at.isoformat() if latest and latest.updated_at else None,
            }
        ), 200
    except Exception as error:
        current_app.logger.error("Adhesive health check failed: %s", error)
        report_health_status("adhesive", False)
        return jsonify({"status": "error", "message": str(error)}), 500


@adhesive_bp.route("/records/notify", methods=["POST"])
def notify_record():
    payload = request.get_json() or {}
    record_identifier = payload.get("id")
    record_code = payload.get("recordId") or payload.get("record_id")

    usage = adhesive_service.find_usage(record_identifier, record_code)

    if usage is None:
        return jsonify({"error": "Record not found"}), 404

    roles = payload.get("roles") or ["store"]
    recipients = User.query.filter(User.role.in_(roles)).all()

    if not recipients:
        return jsonify({"message": "No recipients found for configured roles", "notified": []}), 200

    notified = []
    expire_text = None
    if usage.expire_datetime:
        expire_text = usage.expire_datetime.strftime("%d %b %Y %H:%M")

    for user in recipients:
        notification = Notification(
            user_email=user.email,
            title="[Adhesive] ใกล้ถึงเวลาหมดอายุ",
            message=(
                f"บันทึก {usage.record_id} (กาว {usage.adhesive_type or '-'} "
                f"Line {usage.line_no or '-'}) กำลังจะหมดอายุ"
                + (f" เวลา {expire_text}" if expire_text else "")
            ),
        )
        db.session.add(notification)
        notified.append(user.email)

    db.session.commit()
    record_audit_log(
        "adhesive",
        "notify_usage",
        reference=usage.record_id,
        description="Triggered adhesive usage notification",
        metadata={"roles": roles, "notified": notified},
    )
    return jsonify({"message": "Notification created", "notified": notified}), 200


@adhesive_bp.route("/records/notify-bulk", methods=["POST"])
def notify_bulk():
    """Send notifications for multiple expiring records in one request (load-friendly)."""
    payload = request.get_json() or {}
    record_ids_raw = payload.get("recordIds") or payload.get("record_ids") or []
    if not isinstance(record_ids_raw, list):
        record_ids_raw = []

    record_ids = [str(r).strip() for r in record_ids_raw if r and str(r).strip()]
    if not record_ids:
        return jsonify({"message": "No record IDs provided", "notified": 0, "failed": []}), 200

    roles = payload.get("roles") or ["store"]
    recipients = User.query.filter(User.role.in_(roles)).all()

    if not recipients:
        return jsonify({"message": "No recipients found for configured roles", "notified": 0, "failed": record_ids}), 200

    notified_count = 0
    failed_ids = []

    for record_id in record_ids:
        usage = adhesive_service.find_usage(None, record_id)
        if usage is None:
            failed_ids.append(record_id)
            continue

        expire_text = usage.expire_datetime.strftime("%d %b %Y %H:%M") if usage.expire_datetime else None
        for user in recipients:
            notification = Notification(
                user_email=user.email,
                title="[Adhesive] ใกล้ถึงเวลาหมดอายุ",
                message=(
                    f"บันทึก {usage.record_id} (กาว {usage.adhesive_type or '-'} "
                    f"Line {usage.line_no or '-'}) กำลังจะหมดอายุ"
                    + (f" เวลา {expire_text}" if expire_text else "")
                ),
            )
            db.session.add(notification)
        notified_count += 1

    db.session.commit()
    record_audit_log(
        "adhesive",
        "notify_usage_bulk",
        reference=",".join(record_ids[:5]) + ("..." if len(record_ids) > 5 else ""),
        description="Triggered bulk adhesive usage notifications",
        metadata={"roles": roles, "count": notified_count, "failed": len(failed_ids)},
    )
    return jsonify(
        {"message": f"Notifications created for {notified_count} record(s)", "notified": notified_count, "failed": failed_ids}
    ), 200
