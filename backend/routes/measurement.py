import json
import os
import re
from datetime import datetime

import jwt
from flask import Blueprint, current_app, jsonify, request, send_from_directory
from sqlalchemy.exc import IntegrityError
from sqlalchemy import inspect, or_, text
from sqlalchemy.orm import selectinload

from extensions import db
from models import MeasurementActiveQrLock, MeasurementParameterMaster, MeasurementRequest, MeasurementWorkflowHistory, User
from modules.measurement import MeasurementService, MeasurementServiceError, build_default_lot_pattern_service
from observability import report_health_status
from utils.audit import record_audit_log

measurement_bp = Blueprint("measurement", __name__)

_BACKEND_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
_MEASUREMENT_UPLOAD_ROOT = os.path.join(_BACKEND_ROOT, "uploads", "measurement")
_MFG2_NORMAL_FORMULA_FILE = os.path.join(_BACKEND_ROOT, "data", "measurement", "mfg2_normal_formula.json")
_MFG2_SPECIAL_OPTIONS_FILE = os.path.join(_BACKEND_ROOT, "data", "measurement", "mfg2_special_manual_options.json")
_PVI_NAME_LIST_FILE = os.path.join(_BACKEND_ROOT, "data", "measurement", "pvi_name_list.json")
measurement_service = MeasurementService(backend_root=_BACKEND_ROOT, upload_root=_MEASUREMENT_UPLOAD_ROOT)
lot_pattern_service = build_default_lot_pattern_service(_BACKEND_ROOT)


@measurement_bp.errorhandler(MeasurementServiceError)
def handle_measurement_error(error):
    current_app.logger.error("Measurement service failure: %s", error)
    return jsonify({"status": "error", "message": str(error)}), 500


ROLE_PERMISSIONS = {
    "admin": {"submit", "qa", "approve", "close"},
    "requester": {"submit", "close"},
    "qa": {"qa"},
    "qa_staff": {"qa"},
    "qa_head": {"qa"},
    "tp_line": {"qa"},
    "store": {"qa"},
    "qa_manager": {"approve"},
    "qa_mgr": {"approve"},
}

MEASUREMENT_PLANTS = {"MFG1", "MFG2"}
MEASUREMENT_FLOW_TYPES = {"pltr", "keep_sample", "normal", "special"}
PROCESS_OPTIONS = {"OQA"}
REQUESTER_SECTION_OPTIONS = {"MFG1", "MFG2"}
JUDGMENT_DATA_OPTIONS = {"ป้ายแดง", "ป้ายเหลือง", "ป้ายเขียว"}
MFG2_ZONE_OPTIONS = {"SSA", "DSA", "CLA", "SUS"}
MFG2_ZONE_ORDER = ("SSA", "DSA", "CLA", "SUS")
MFG1_KEEP_SAMPLE_PART_OPTIONS = {"J-NHK", "T-NHK"}
MFG1_KEEP_SAMPLE_PARAMETER = "Keep sample"
MFG2_MODEL_ZONE_MATRIX = {
    "LITHIUM": {"SSA", "SUS"},
    "IRIS": {"DSA", "SUS"},
    "PINE": {"CLA", "SUS"},
    "TRIDENT": {"DSA", "CLA", "SUS"},
    "RANSEUR": {"DSA", "CLA", "SUS"},
    "KAGRA": {"DSA", "CLA", "SUS"},
}

MEASUREMENT_QA_ROLES = ["qa", "qa_staff", "qa_head", "tp_line", "store"]
MEASUREMENT_MANAGER_ROLES = ["qa_manager", "qa_mgr"]

QA_RECEIVE_ALLOWED_STATUSES = {"pending"}
QA_UPDATE_ALLOWED_STATUSES = {"receive", "return"}
CLOSE_ALLOWED_STATUSES = {"return", "closed"}
ACTIVE_MEASUREMENT_STATUSES = {"pending", "receive", "return"}

QA_ACTION_ROLES = {"admin", "qa", "qa_staff", "qa_head"}
QA_UPDATE_ROLES = {"admin", "qa", "qa_staff", "qa_head", "tp_line", "store"}
CLOSE_ACTION_ROLES = {"admin", "requester", "qa", "qa_staff", "qa_head"}

STATUS_STAGE_MAP = {
    "pending": "qa",
    "receive": "tp_transfer",
    "return": "requester",
    "closed": "closed",
    # legacy statuses still mapped for older records
    "submitted": "qa",
    "qa_in_progress": "qa",
    "qa_completed": "qa_manager",
    "manager_approved": "closed",
    "manager_rejected": "closed",
}

_SCHEMA_READY = False
_TABLE_MISSING = False
_MFG2_NORMAL_FORMULA_CACHE = None
_MFG2_NORMAL_FORMULA_CACHE_MTIME = None
_MFG2_SPECIAL_OPTIONS_CACHE = None
_MFG2_SPECIAL_OPTIONS_CACHE_MTIME = None
_PVI_NAME_LIST_CACHE = None
_PVI_NAME_LIST_CACHE_MTIME = None

MFG2_MASTER_FALLBACK_ROWS = [
    {
        "plant": "MFG2",
        "modelFamily": "Trident 4.x.x",
        "zoneCode": "DSA",
        "zoneLabel": "DSA ZONE",
        "parameterCode": "DSA",
        "parameterName": "DSA",
        "sortOrder": 10,
        "active": True,
        "requiresSpecialDetail": False,
        "defaultUnit": "pcs",
        "defaultQty": None,
        "requireRemark": False,
        "sourceFile": "Trident 4 (customer requirement draft)",
    },
    {
        "plant": "MFG2",
        "modelFamily": "Trident 4.x.x",
        "zoneCode": "DSA",
        "zoneLabel": "DSA ZONE",
        "parameterCode": "SPECIAL_TEST",
        "parameterName": "Special test",
        "sortOrder": 99,
        "active": True,
        "requiresSpecialDetail": True,
        "defaultUnit": "pcs",
        "defaultQty": None,
        "requireRemark": False,
        "sourceFile": "Trident 4 (customer requirement draft)",
    },
    {
        "plant": "MFG2",
        "modelFamily": "Trident 4.x.x",
        "zoneCode": "CLA",
        "zoneLabel": "CLA ZONE",
        "parameterCode": "CLA",
        "parameterName": "CLA",
        "sortOrder": 10,
        "active": True,
        "requiresSpecialDetail": False,
        "defaultUnit": "pcs",
        "defaultQty": None,
        "requireRemark": False,
        "sourceFile": "Trident 4 (customer requirement draft)",
    },
    {
        "plant": "MFG2",
        "modelFamily": "Trident 4.x.x",
        "zoneCode": "CLA",
        "zoneLabel": "CLA ZONE",
        "parameterCode": "SPECIAL_TEST",
        "parameterName": "Special test",
        "sortOrder": 99,
        "active": True,
        "requiresSpecialDetail": True,
        "defaultUnit": "pcs",
        "defaultQty": None,
        "requireRemark": False,
        "sourceFile": "Trident 4 (customer requirement draft)",
    },
    {
        "plant": "MFG2",
        "modelFamily": "Trident 4.x.x",
        "zoneCode": "SUS",
        "zoneLabel": "SUS ZONE",
        "parameterCode": "FX_GL",
        "parameterName": "FX-GL",
        "sortOrder": 10,
        "active": True,
        "requiresSpecialDetail": False,
        "defaultUnit": "pcs",
        "defaultQty": None,
        "requireRemark": False,
        "sourceFile": "Trident 4 (customer requirement draft)",
    },
    {
        "plant": "MFG2",
        "modelFamily": "Trident 4.x.x",
        "zoneCode": "SUS",
        "zoneLabel": "SUS ZONE",
        "parameterCode": "FPP",
        "parameterName": "FPP",
        "sortOrder": 20,
        "active": True,
        "requiresSpecialDetail": False,
        "defaultUnit": "pcs",
        "defaultQty": None,
        "requireRemark": False,
        "sourceFile": "Trident 4 (customer requirement draft)",
    },
    {
        "plant": "MFG2",
        "modelFamily": "Trident 4.x.x",
        "zoneCode": "SUS",
        "zoneLabel": "SUS ZONE",
        "parameterCode": "SPECIAL_TEST",
        "parameterName": "Special test",
        "sortOrder": 99,
        "active": True,
        "requiresSpecialDetail": True,
        "defaultUnit": "pcs",
        "defaultQty": None,
        "requireRemark": False,
        "sourceFile": "Trident 4 (customer requirement draft)",
    },
]


def _zone_label(zone_code: str | None) -> str:
    zone = (zone_code or "").strip().upper()
    return f"{zone} ZONE" if zone else ""


def _safe_measurement_code(value: str | None) -> str:
    cleaned = re.sub(r"[^A-Z0-9]+", "_", (value or "").strip().upper())
    cleaned = re.sub(r"_+", "_", cleaned).strip("_")
    return cleaned[:60]


def _normalize_keep_sample_part(value: str | None) -> str:
    text_value = str(value or "").strip().upper().replace("_", "-").replace(" ", "")
    if text_value in {"JNHK", "J-NHK"}:
        return "J-NHK"
    if text_value in {"TNHK", "T-NHK"}:
        return "T-NHK"
    return ""


def _build_keep_sample_line_code(part_code: str | None, line_no: str | None) -> str:
    normalized_part = _normalize_keep_sample_part(part_code)
    line_digits = re.sub(r"[^0-9]", "", line_no or "")
    if not normalized_part or not line_digits:
        return ""
    return f"{normalized_part[0]}{line_digits[-2:].zfill(2)}"


def _normalize_lot_type(value: str | None) -> str:
    text_value = (value or "").strip().upper().replace(" ", "").replace("-", "").replace("_", "")
    if text_value in {"4", "LOT4"}:
        return "LOT_4"
    if text_value in {"9", "LOT9"}:
        return "LOT_9"
    return ""


def _infer_mfg2_lot_type(lot_number: str | None) -> str:
    return lot_pattern_service.infer_lot_type(lot_number)


def _load_mfg2_normal_formula_catalog() -> dict:
    global _MFG2_NORMAL_FORMULA_CACHE, _MFG2_NORMAL_FORMULA_CACHE_MTIME

    current_mtime = None
    try:
        current_mtime = os.path.getmtime(_MFG2_NORMAL_FORMULA_FILE)
    except OSError:
        current_mtime = None

    if _MFG2_NORMAL_FORMULA_CACHE is not None and _MFG2_NORMAL_FORMULA_CACHE_MTIME == current_mtime:
        return _MFG2_NORMAL_FORMULA_CACHE

    payload = {"sourceFile": "", "items": []}
    try:
        with open(_MFG2_NORMAL_FORMULA_FILE, "r", encoding="utf-8") as handle:
            raw = json.load(handle)
        payload = {
            "sourceFile": raw.get("sourceFile") or os.path.basename(_MFG2_NORMAL_FORMULA_FILE),
            "items": raw.get("items") if isinstance(raw.get("items"), list) else [],
        }
    except FileNotFoundError:
        current_app.logger.warning("MFG2 normal formula file not found: %s", _MFG2_NORMAL_FORMULA_FILE)
    except Exception as error:
        current_app.logger.warning("Failed to load MFG2 normal formula file: %s", error)

    _MFG2_NORMAL_FORMULA_CACHE = payload
    _MFG2_NORMAL_FORMULA_CACHE_MTIME = current_mtime
    return payload


def _sort_mfg2_zones(zones: set[str] | list[str] | tuple[str, ...]) -> list[str]:
    zone_list = {str(zone or "").strip().upper() for zone in (zones or []) if str(zone or "").strip()}
    return sorted(zone_list, key=lambda zone: MFG2_ZONE_ORDER.index(zone) if zone in MFG2_ZONE_ORDER else len(MFG2_ZONE_ORDER))


def _load_mfg2_special_manual_options() -> dict:
    global _MFG2_SPECIAL_OPTIONS_CACHE, _MFG2_SPECIAL_OPTIONS_CACHE_MTIME

    current_mtime = None
    try:
        current_mtime = os.path.getmtime(_MFG2_SPECIAL_OPTIONS_FILE)
    except OSError:
        current_mtime = None

    if _MFG2_SPECIAL_OPTIONS_CACHE is not None and _MFG2_SPECIAL_OPTIONS_CACHE_MTIME == current_mtime:
        return _MFG2_SPECIAL_OPTIONS_CACHE

    payload = {"sourceFile": "", "zones": [], "processes": [], "measurementParameters": []}
    try:
        with open(_MFG2_SPECIAL_OPTIONS_FILE, "r", encoding="utf-8") as handle:
            raw = json.load(handle)
        payload = {
            "sourceFile": raw.get("sourceFile") or os.path.basename(_MFG2_SPECIAL_OPTIONS_FILE),
            "zones": [str(value or "").strip().upper() for value in raw.get("zones", []) if str(value or "").strip()],
            "processes": [str(value or "").strip() for value in raw.get("processes", []) if str(value or "").strip()],
            "measurementParameters": [
                str(value or "").strip() for value in raw.get("measurementParameters", []) if str(value or "").strip()
            ],
        }
    except FileNotFoundError:
        current_app.logger.warning("MFG2 special options file not found: %s", _MFG2_SPECIAL_OPTIONS_FILE)
    except Exception as error:
        current_app.logger.warning("Failed to load MFG2 special options file: %s", error)

    _MFG2_SPECIAL_OPTIONS_CACHE = payload
    _MFG2_SPECIAL_OPTIONS_CACHE_MTIME = current_mtime
    return payload


def _normalize_manual_option(value: str | None) -> str:
    return re.sub(r"\s+", " ", str(value or "").strip()).casefold()


def _load_pvi_name_list() -> dict:
    global _PVI_NAME_LIST_CACHE, _PVI_NAME_LIST_CACHE_MTIME

    current_mtime = None
    try:
        current_mtime = os.path.getmtime(_PVI_NAME_LIST_FILE)
    except OSError:
        current_mtime = None

    if _PVI_NAME_LIST_CACHE is not None and _PVI_NAME_LIST_CACHE_MTIME == current_mtime:
        return _PVI_NAME_LIST_CACHE

    payload = {"sourceFile": "", "items": []}
    try:
        with open(_PVI_NAME_LIST_FILE, "r", encoding="utf-8") as handle:
            raw = json.load(handle)
        payload = {
            "sourceFile": raw.get("sourceFile") or os.path.basename(_PVI_NAME_LIST_FILE),
            "items": [str(value or "").strip() for value in raw.get("items", []) if str(value or "").strip()],
        }
    except FileNotFoundError:
        current_app.logger.warning("PVI name list file not found: %s", _PVI_NAME_LIST_FILE)
    except Exception as error:
        current_app.logger.warning("Failed to load PVI name list file: %s", error)

    _PVI_NAME_LIST_CACHE = payload
    _PVI_NAME_LIST_CACHE_MTIME = current_mtime
    return payload


def _get_mfg2_normal_formula_zones(model_family: str) -> list[str]:
    normalized_model_family = (model_family or "").strip()
    if not normalized_model_family:
        return []

    catalog = _load_mfg2_normal_formula_catalog()
    zones = {
        str(row.get("zoneCode") or "").strip().upper()
        for row in catalog.get("items", [])
        if (row.get("modelFamily") or "").strip() == normalized_model_family and str(row.get("zoneCode") or "").strip()
    }
    return _sort_mfg2_zones(zones)


def _get_mfg2_normal_formula_rows(
    *,
    model_family: str,
    zone_code: str,
    sample_set: str | None = None,
    lot_type: str | None = None,
) -> list[dict]:
    normalized_model_family = (model_family or "").strip()
    normalized_zone = (zone_code or "").strip().upper()
    normalized_sample_set = (sample_set or "").strip()
    normalized_lot_type = _normalize_lot_type(lot_type)

    catalog = _load_mfg2_normal_formula_catalog()
    items = []
    for row in catalog.get("items", []):
        if (row.get("modelFamily") or "").strip() != normalized_model_family:
            continue
        if (row.get("zoneCode") or "").strip().upper() != normalized_zone:
            continue
        if normalized_sample_set and (row.get("sampleSet") or "").strip() != normalized_sample_set:
            continue
        if normalized_lot_type == "LOT_4" and not bool(row.get("lot4")):
            continue
        if normalized_lot_type == "LOT_9" and not bool(row.get("lot9")):
            continue
        items.append(dict(row))

    return sorted(items, key=lambda entry: int(entry.get("sortOrder") or 0))


def _serialize_mfg2_normal_formula(*, model_family: str, zone_code: str) -> dict:
    rows = _get_mfg2_normal_formula_rows(model_family=model_family, zone_code=zone_code)
    sample_sets = sorted({str(row.get("sampleSet") or "").strip() for row in rows if row.get("sampleSet")})
    grouped: dict[str, dict[str, list[dict]]] = {}
    for row in rows:
        sample_set = str(row.get("sampleSet") or "").strip()
        grouped.setdefault(sample_set, {})
        if row.get("lot4"):
            grouped[sample_set].setdefault("LOT_4", []).append(dict(row))
        if row.get("lot9"):
            grouped[sample_set].setdefault("LOT_9", []).append(dict(row))

    return {
        "sourceFile": _load_mfg2_normal_formula_catalog().get("sourceFile") or "",
        "modelFamily": model_family,
        "zoneCode": zone_code,
        "sampleSets": sample_sets,
        "lotTypes": ["LOT_4", "LOT_9"],
        "items": rows,
        "grouped": grouped,
    }


def _build_mfg2_normal_request_items(
    *,
    model_family: str,
    zone_code: str,
    sample_set: str,
    lot_type: str,
    item_overrides: list[dict] | None = None,
) -> list[dict]:
    normalized_zone = (zone_code or "").strip().upper()
    normalized_sample_set = (sample_set or "").strip()
    normalized_lot_type = _normalize_lot_type(lot_type)
    if not normalized_zone:
        raise ValueError("Zone is required for MFG2 Normal.")
    if not normalized_sample_set:
        raise ValueError("Sample set is required for MFG2 Normal.")
    if not normalized_lot_type:
        raise ValueError("Lot type is required for MFG2 Normal.")

    formula_rows = _get_mfg2_normal_formula_rows(
        model_family=model_family,
        zone_code=normalized_zone,
        sample_set=normalized_sample_set,
        lot_type=normalized_lot_type,
    )
    if not formula_rows:
        raise ValueError(
            f"ไม่พบสูตร MFG2 Normal สำหรับ {model_family} / {normalized_zone} / {normalized_sample_set} / {normalized_lot_type}"
        )

    overrides_by_key = {}
    for entry in item_overrides or []:
        key = (
            str(entry.get("processCode") or "").strip().upper(),
            str(entry.get("measurementParameter") or "").strip(),
        )
        if key[0] and key[1]:
            overrides_by_key[key] = entry

    built_items: list[dict] = []
    for index, row in enumerate(formula_rows, start=1):
        key = (
            str(row.get("processCode") or "").strip().upper(),
            str(row.get("measurementParameter") or "").strip(),
        )
        override = overrides_by_key.get(key, {})
        sample_qty = row.get("defaultQty") or 1
        try:
            sample_qty = int(sample_qty)
        except (TypeError, ValueError):
            sample_qty = int(row.get("defaultQty") or 1)
        if sample_qty <= 0:
            sample_qty = int(row.get("defaultQty") or 1)

        built_items.append(
            {
                "sequenceNo": index,
                "zoneCode": normalized_zone,
                "zoneLabel": _zone_label(normalized_zone),
                "processCode": str(row.get("processCode") or "").strip(),
                "parameterCode": _safe_measurement_code(
                    f"{row.get('processCode') or ''}_{row.get('measurementParameter') or ''}"
                ),
                "measurementParameter": str(row.get("measurementParameter") or "").strip(),
                "specialTestDetail": "",
                "sampleQty": sample_qty,
                "unit": str(row.get("defaultUnit") or "pcs").strip() or "pcs",
                "remark": "",
                "sampleReturn": override.get("sampleReturn"),
                "tpTransferData": str(override.get("tpTransferData") or "").strip(),
            }
        )

    return built_items


def _validate_mfg2_special_items(
    items: list[dict],
    *,
    model_family: str,
    zone_code: str,
) -> list[dict]:
    normalized_model_family = (model_family or "").strip()
    normalized_zone = (zone_code or "").strip().upper()
    if not normalized_model_family:
        raise ValueError("ไม่สามารถระบุ Model family ของ MFG2 จาก QR code ได้")
    if not normalized_zone:
        raise ValueError("Zone is required for MFG2 Special.")

    special_options = _load_mfg2_special_manual_options()
    allowed_zones = set(special_options.get("zones") or [])
    if normalized_zone not in allowed_zones:
        raise ValueError(f"Zone '{normalized_zone}' is invalid.")

    process_lookup = {
        _normalize_manual_option(option): option for option in (special_options.get("processes") or []) if option
    }
    parameter_lookup = {
        _normalize_manual_option(option): option
        for option in (special_options.get("measurementParameters") or [])
        if option
    }

    result: list[dict] = []
    for index, item in enumerate(items, start=1):
        process_code = str(item.get("processCode") or item.get("process") or "").strip()
        parameter_name = str(item.get("measurementParameter") or "").strip()
        remark = str(item.get("remark") or "").strip()
        if not process_code:
            raise ValueError(f"Process is required on row {index} for MFG2 Special.")
        if not parameter_name:
            raise ValueError(f"Measurement parameter is required on row {index} for MFG2 Special.")

        normalized_process = _normalize_manual_option(process_code)
        normalized_parameter = _normalize_manual_option(parameter_name)
        if normalized_process not in process_lookup:
            raise ValueError(f"Process '{process_code}' is not allowed on row {index} for MFG2 Special.")
        if normalized_parameter not in parameter_lookup:
            raise ValueError(
                f"Measurement parameter '{parameter_name}' is not allowed on row {index} for MFG2 Special."
            )
        if not remark:
            raise ValueError(f"Remark is required on row {index} for MFG2 Special.")

        result.append(
            {
                **item,
                "zoneCode": normalized_zone,
                "zoneLabel": _zone_label(normalized_zone),
                "processCode": process_lookup[normalized_process],
                "parameterCode": str(
                    item.get("parameterCode") or _safe_measurement_code(parameter_lookup[normalized_parameter])
                ).strip(),
                "measurementParameter": parameter_lookup[normalized_parameter],
                "unit": str(item.get("unit") or "pcs").strip() or "pcs",
                "specialTestDetail": str(item.get("specialTestDetail") or "").strip(),
                "remark": remark,
            }
        )
    return result


def _normalize_role(value: str | None) -> str:
    return measurement_service.normalize_role(value)


def _require_user(permission: str | None = None):
    token = request.headers.get("Authorization", "").strip()
    if not token.startswith("Bearer "):
        return None, (jsonify({"message": "Authorization header missing"}), 401)
    token_value = token.split(" ", 1)[1]

    try:
        decoded = jwt.decode(token_value, current_app.config["SECRET_KEY"], algorithms=["HS256"])
    except jwt.ExpiredSignatureError:
        return None, (jsonify({"message": "Token expired"}), 401)
    except jwt.InvalidTokenError:
        return None, (jsonify({"message": "Invalid token"}), 401)

    user_id = decoded.get("sub") or decoded.get("user_id")
    user = User.query.get(user_id) if user_id else None
    if not user:
        return None, (jsonify({"message": "User not found"}), 404)

    role_key = _normalize_role(user.role)
    if permission and permission not in ROLE_PERMISSIONS.get(role_key, set()):
        return None, (
            jsonify({"message": "You are not authorized to perform this action."}),
            403,
        )
    return user, None


def _current_role_from_status(status: str | None) -> str:
    return STATUS_STAGE_MAP.get((status or "").strip(), "qa")


def _append_history(
    measurement: MeasurementRequest,
    stage: str,
    action: str,
    user: User | None = None,
    comment: str | None = None,
) -> None:
    measurement_service.append_history(measurement, stage, action, user=user, comment=comment)


def _serialize_measurement(measurement: MeasurementRequest) -> dict:
    return measurement_service.serialize(measurement, _current_role_from_status)


def _notify_measurement(
    measurement: MeasurementRequest,
    message: str,
    roles: list[str] | None = None,
    extra_emails: list[str] | None = None,
    attachments: list[dict] | None = None,
) -> None:
    measurement_service.notify_measurement(measurement, message, roles, extra_emails, attachments)


def _save_file(file_storage, category: str):
    return measurement_service.save_file(file_storage, category)


def _generate_doc_no(
    process: str | None = None,
    line_no: str | None = None,
    tag_no: str | None = None,
    prefix_code: str | None = None,
    line_code_override: str | None = None,
) -> str:
    return measurement_service.generate_doc_no_for_context(
        process=process,
        line_no=line_no,
        tag_no=tag_no,
        prefix_code=prefix_code,
        line_code_override=line_code_override,
    )


def _find_measurement(identifier: str | None):
    return measurement_service.find_measurement(identifier)


def _build_summary(requester_section: str | None = None):
    return measurement_service.build_summary(requester_section=requester_section)


def _get_request_user() -> User | None:
    token = request.headers.get("Authorization", "").strip()
    if not token.startswith("Bearer "):
        return None

    token_value = token.split(" ", 1)[1]
    try:
        decoded = jwt.decode(token_value, current_app.config["SECRET_KEY"], algorithms=["HS256"])
        user_id = decoded.get("sub") or decoded.get("user_id")
        return User.query.get(user_id) if user_id else None
    except Exception:
        return None


def _normalize_measurement_visibility_section(value: str | None) -> str:
    raw = str(value or "").strip().upper()
    compact = re.sub(r"[^A-Z0-9]", "", raw)
    if compact == "MFG1":
        return "MFG1"
    if compact == "MFG2":
        return "MFG2"
    return ""


def _resolve_visible_measurement_section(current_user: User | None) -> str | None:
    if not current_user:
        return None

    role_key = _normalize_role(current_user.role)
    if role_key == "admin":
        return None

    section = _normalize_measurement_visibility_section(current_user.department)
    return section or None


def _apply_measurement_visibility(query, current_user: User | None):
    visible_section = _resolve_visible_measurement_section(current_user)
    if visible_section:
        return query.filter(MeasurementRequest.requester_section == visible_section)
    return query


def _can_access_measurement(current_user: User | None, measurement: MeasurementRequest) -> bool:
    visible_section = _resolve_visible_measurement_section(current_user)
    if not visible_section:
        return True
    measurement_section = _normalize_measurement_visibility_section(measurement.requester_section)
    return measurement_section == visible_section


def _serve_measurement_file(relative_path: str | None, download_name: str | None = None):
    if not relative_path:
        return jsonify({"message": "File not found"}), 404

    safe_root = os.path.abspath(_BACKEND_ROOT)
    abs_path = os.path.abspath(os.path.join(safe_root, relative_path))
    if not abs_path.startswith(safe_root):
        return jsonify({"message": "Invalid file path"}), 400

    directory, filename = os.path.split(abs_path)
    if not os.path.isfile(abs_path):
        return jsonify({"message": "File not found"}), 404

    return send_from_directory(directory, filename, as_attachment=True, download_name=download_name or filename)


def _parse_qr_code_tag(value: str) -> dict:
    raw = (value or "").strip()

    def _decode_ascii_triplets(text: str) -> str:
        digits = re.sub(r"\s+", "", text or "")
        if not digits.isdigit() or len(digits) < 9 or len(digits) % 3 != 0:
            return text
        chars = []
        for index in range(0, len(digits), 3):
            code = int(digits[index : index + 3])
            if code < 32 or code > 126:
                return text
            chars.append(chr(code))
        decoded = "".join(chars).strip()
        pipe_parts = [segment.strip() for segment in decoded.split("|")]
        if (
            "$" in decoded
            or "||" in decoded
            or decoded.lower().startswith("line ")
            or (len(pipe_parts) == 6 and all(pipe_parts[:3]))
        ):
            return decoded
        return text

    normalized = (
        _decode_ascii_triplets(raw)
        .replace("\u200b", "")
        .replace("\u200c", "")
        .replace("\u200d", "")
        .replace("\ufeff", "")
        .replace("\\$", "$")
        .replace("＄", "$")
        .replace("﹩", "$")
        .replace("｜", "|")
        .replace("￨", "|")
    )
    normalized = re.sub(r"\s*[$|]\s*", lambda match: re.sub(r"\s+", "", match.group(0)), normalized).strip()
    parts = [segment.strip() for segment in re.split(r"[$|]", normalized) if segment and segment.strip()]

    line_no = ""
    model = ""
    version = ""
    tag_no = ""
    qr_type = "unknown"
    payload_fields = {}

    if "||" in normalized:
        lot_name, remainder = normalized.split("||", 1)
        mammos_parts = remainder.split("|")
        if lot_name.strip() and len(mammos_parts) >= 4:
            qr_type = "mammos_payload"
            model = str(mammos_parts[1] or "").strip()
            version = str(mammos_parts[2] or "").strip()
            payload_fields = {
                "lotName": lot_name.strip(),
                "qaMc": str(mammos_parts[0] or "").strip(),
                "model": model,
                "version": version,
                "inspector": str(mammos_parts[3] or "").strip(),
                "noteA": str(mammos_parts[4] or "").strip(),
                "noteB": str(mammos_parts[5] or "").strip(),
                "noteC": str(mammos_parts[6] or "").strip(),
                "noteD": str(mammos_parts[7] or "").strip(),
                "noteE": str(mammos_parts[8] or "").strip(),
            }

    if qr_type == "unknown" and parts:
        line_match = re.search(r"(\d+)", parts[0])
        if line_match:
            line_no = line_match.group(1)

    if qr_type == "unknown" and len(parts) >= 4:
        model = parts[1]
        version = parts[2]
        tag_match = re.search(r"(\d+)", parts[3])
        tag_no = tag_match.group(1) if tag_match else ""
        if line_no and model and version and tag_no:
            qr_type = "request_tag"
    elif qr_type == "unknown" and len(parts) >= 3:
        second = parts[1]
        tag_candidate = parts[2]

        version_match = re.search(r"(V(?:ersion)?\.?\s*[0-9]+(?:\.[0-9]+)*)", second, flags=re.IGNORECASE)
        if version_match:
            version = version_match.group(1).replace("Version", "V").replace(" ", "")
            model = second[: version_match.start()].strip() or second.strip()
        else:
            model = second.strip()

        tag_match = re.search(r"(\d+)", tag_candidate)
        tag_no = tag_match.group(1) if tag_match else ""
        if line_no and model and version and tag_no:
            qr_type = "request_tag"

    if qr_type == "unknown" and (not line_no or not model or not version or not tag_no) and normalized:
        compact_match = re.search(
            r"line\s*(\d+).{0,5}?([a-z][a-z0-9\s/-]*?)\s*(v\.?\s*\d+(?:\.\d+)*)\s*(?:[$|]|\s)*(?:no\.?\s*)?(\d+)",
            normalized,
            flags=re.IGNORECASE,
        )
        if compact_match:
            line_no = line_no or compact_match.group(1)
            model = model or compact_match.group(2).strip()
            version = version or re.sub(r"\s+", "", compact_match.group(3))
            tag_no = tag_no or compact_match.group(4)
            if line_no and model and version and tag_no:
                qr_type = "request_tag"

    if qr_type == "unknown" and "|" in normalized and "||" not in normalized:
        pipe_parts = [str(segment or "").strip() for segment in normalized.split("|")]
        if len(pipe_parts) == 6:
            first_field, payload_model, payload_version, payload_code_a, payload_code_b, payload_lot = pipe_parts
            model = model or payload_model
            version = version or payload_version
            if re.fullmatch(r"J-NHK", first_field, flags=re.IGNORECASE):
                qr_type = "keep_sample_jnhk_payload"
                payload_fields = {
                    "partCode": first_field,
                    "model": payload_model,
                    "version": payload_version,
                    "remarkCode": payload_code_a,
                    "areaCode": payload_code_b,
                    "lotNo": payload_lot,
                }
            else:
                qr_type = "generic_six_field_payload"
                line_no = line_no or first_field
                payload_fields = {
                    "firstField": first_field,
                    "lineCode": first_field,
                    "model": payload_model,
                    "version": payload_version,
                    "remarkCode": payload_code_a,
                    "areaCode": payload_code_b,
                    "lotNo": payload_lot,
                }

    return {
        "raw": raw,
        "normalized": normalized,
        "lineNo": line_no,
        "model": model,
        "version": version,
        "tagNo": tag_no,
        "qrType": qr_type,
        "payloadFields": payload_fields,
    }


def _build_qr_key(value: str) -> str:
    parsed = _parse_qr_code_tag(value)
    line_no = re.sub(r"\D", "", parsed.get("lineNo") or "")
    model = re.sub(r"\s+", " ", parsed.get("model") or "").strip()
    version = re.sub(r"\s+", "", parsed.get("version") or "").strip()
    tag_no = re.sub(r"\D", "", parsed.get("tagNo") or "")

    if line_no and model and tag_no:
        canonical_line = line_no.lstrip("0") or "0"
        canonical_tag = tag_no.lstrip("0") or "0"
        parts = [f"LINE {canonical_line}", model]
        if version:
            parts.append(version)
        parts.append(f"NO.{canonical_tag}")
        return "$".join(parts).upper()

    candidate = (parsed.get("normalized") or parsed.get("raw") or "").strip()
    if not candidate:
        return ""
    if "$" in candidate:
        parts = [segment.strip() for segment in candidate.split("$") if segment and segment.strip()]
        candidate = "$".join(parts)
    candidate = re.sub(r"\s+", " ", candidate).strip()
    return candidate.upper()


def _build_exact_text_match_clauses(column, candidates: list[str]):
    seen = []
    clauses = []
    for candidate in candidates:
        text_candidate = str(candidate or "").strip()
        if not text_candidate:
            continue
        key = text_candidate.casefold()
        if key in seen:
            continue
        seen.append(key)
        clauses.append(column == text_candidate)
    return clauses


def _digits_only(value: str | None) -> str:
    return re.sub(r"\D", "", value or "")


def _match_measurement_from_payload(parsed: dict):
    qr_type = (parsed.get("qrType") or "").strip().lower()
    if qr_type not in {"keep_sample_jnhk_payload", "mammos_payload"}:
        return None

    fields = parsed.get("payloadFields") or {}
    lot_number = str(fields.get("lotNo") or fields.get("lotName") or "").strip()
    model = str(fields.get("model") or "").strip()
    version = str(fields.get("version") or "").strip()

    if not lot_number or not model:
        return None

    base_query = (
        MeasurementRequest.query.filter(MeasurementRequest.status.in_(tuple(ACTIVE_MEASUREMENT_STATUSES)))
        .filter(MeasurementRequest.lot_number == lot_number)
        .filter(MeasurementRequest.model == model)
        .order_by(MeasurementRequest.created_at.desc())
    )
    if version:
        base_query = base_query.filter(MeasurementRequest.version == version)

    candidates = base_query.all()
    if not candidates:
        return None

    if qr_type == "keep_sample_jnhk_payload":
        part_code = _normalize_keep_sample_part(fields.get("partCode"))
        if part_code:
            filtered = [
                candidate
                for candidate in candidates
                if (candidate.flow_type or "").strip().lower() == "keep_sample"
                and _normalize_keep_sample_part(candidate.part_code) == part_code
            ]
            if len(filtered) == 1:
                return filtered[0]
            return filtered[0] if filtered else None

    if qr_type == "mammos_payload":
        qa_mc = str(fields.get("qaMc") or "").strip()
        inspector = str(fields.get("inspector") or "").strip()
        filtered = [
            candidate
            for candidate in candidates
            if (not qa_mc or str(candidate.qa_machine or "").strip() == qa_mc)
            and (not inspector or str(candidate.qa_inspector or "").strip() == inspector)
        ]
        if len(filtered) == 1:
            return filtered[0]
        if filtered:
            return filtered[0]

    return candidates[0]


def _infer_measurement_model_family(model: str | None, version: str | None) -> str:
    model_text = (model or "").strip().lower()
    version_text = (version or "").strip().lower()

    if "trident" in model_text and (version_text.startswith("v.4") or version_text.startswith("4")):
        return "Trident 4.x.x"
    if "trident" in model_text and (version_text.startswith("v.3") or version_text.startswith("3")):
        return "Trident 3.x.x"
    if "trident" in model_text:
        return "Trident"
    if "ranseur" in model_text:
        return "Ranseur"
    if "pine" in model_text:
        return "Pine"
    if "lithium" in model_text:
        return "Lithium"
    if "iris" in model_text or "irish" in model_text:
        return "Iris"
    if "kagra" in model_text:
        return "KAGRA"
    return ""


def _get_allowed_mfg2_zones_for_model_family(model_family: str | None) -> set[str]:
    family = (model_family or "").strip()
    if not family:
        return set()

    family_upper = family.upper()
    if family_upper.startswith("TRIDENT"):
        return set(MFG2_MODEL_ZONE_MATRIX.get("TRIDENT", set()))
    if family_upper.startswith("IRIS"):
        return set(MFG2_MODEL_ZONE_MATRIX.get("IRIS", set()))
    if family_upper.startswith("LITHIUM"):
        return set(MFG2_MODEL_ZONE_MATRIX.get("LITHIUM", set()))
    if family_upper.startswith("PINE"):
        return set(MFG2_MODEL_ZONE_MATRIX.get("PINE", set()))
    if family_upper.startswith("RANSEUR"):
        return set(MFG2_MODEL_ZONE_MATRIX.get("RANSEUR", set()))
    if family_upper.startswith("KAGRA"):
        return set(MFG2_MODEL_ZONE_MATRIX.get("KAGRA", set()))
    return set()


def _seed_measurement_parameter_master_defaults() -> None:
    # Seed only a minimal confirmed set (Trident 4.x.x) to bootstrap MFG2 UI.
    seeded_any = False
    for row in MFG2_MASTER_FALLBACK_ROWS:
        exists = (
            MeasurementParameterMaster.query.filter_by(
                plant=row["plant"],
                model_family=row["modelFamily"],
                zone_code=row["zoneCode"],
                parameter_code=row["parameterCode"],
            ).first()
        )
        if exists:
            continue
        db.session.add(
            MeasurementParameterMaster(
                plant=row["plant"],
                model_family=row["modelFamily"],
                zone_code=row["zoneCode"],
                zone_label=row["zoneLabel"],
                parameter_code=row["parameterCode"],
                parameter_name=row["parameterName"],
                sort_order=int(row.get("sortOrder") or 100),
                active=bool(row.get("active", True)),
                requires_special_detail=bool(row.get("requiresSpecialDetail", False)),
                default_unit=(row.get("defaultUnit") or "pcs"),
                default_qty=row.get("defaultQty"),
                require_remark=bool(row.get("requireRemark", False)),
                source_file=row.get("sourceFile"),
                note=row.get("note"),
            )
        )
        seeded_any = True
    if seeded_any:
        db.session.commit()


def _serialize_measurement_master_rows(rows: list[MeasurementParameterMaster]) -> dict:
    items = [row.to_dict() for row in rows]
    grouped: dict[str, dict[str, list[dict]]] = {}
    model_families: list[str] = []
    for item in items:
        model_family = item.get("modelFamily") or ""
        zone_code = item.get("zoneCode") or ""
        if model_family and model_family not in model_families:
            model_families.append(model_family)
        if model_family not in grouped:
            grouped[model_family] = {}
        grouped[model_family].setdefault(zone_code, []).append(item)

    zones = sorted(
        {
            (item.get("zoneCode") or "").upper()
            for item in items
            if (item.get("zoneCode") or "").strip()
        }
    )

    return {
        "items": items,
        "modelFamilies": sorted(model_families),
        "zones": zones,
        "grouped": grouped,
    }


def _load_measurement_master_items_for_validation(plant: str, model_family: str) -> list[dict]:
    rows = (
        MeasurementParameterMaster.query.filter(MeasurementParameterMaster.plant == (plant or "").strip().upper())
        .filter(MeasurementParameterMaster.model_family == (model_family or "").strip())
        .filter(MeasurementParameterMaster.active.is_(True))
        .order_by(
            MeasurementParameterMaster.zone_code.asc(),
            MeasurementParameterMaster.sort_order.asc(),
            MeasurementParameterMaster.parameter_name.asc(),
        )
        .all()
    )
    if rows:
        return [row.to_dict() for row in rows]

    # Fallback for bootstrap phase before all master rows are seeded.
    items: list[dict] = []
    for row in MFG2_MASTER_FALLBACK_ROWS:
        if (row.get("plant") or "").strip().upper() != (plant or "").strip().upper():
            continue
        if (row.get("modelFamily") or "").strip() != (model_family or "").strip():
            continue
        if not row.get("active", True):
            continue
        items.append(dict(row))
    return items


def _validate_and_normalize_mfg2_items(
    items: list[dict],
    *,
    model_family: str,
    plant: str = "MFG2",
) -> list[dict]:
    normalized_model_family = (model_family or "").strip()
    if not normalized_model_family:
        raise ValueError("ไม่สามารถระบุ Model family ของ MFG2 จาก QR code ได้")

    allowed_zones_for_model = _get_allowed_mfg2_zones_for_model_family(normalized_model_family)

    master_items = _load_measurement_master_items_for_validation(plant, normalized_model_family)
    if not master_items:
        raise ValueError(f"ยังไม่มี master parameter สำหรับ {normalized_model_family} กรุณาให้ admin เพิ่ม master ก่อน")

    by_zone_code: dict[str, dict[str, dict]] = {}
    by_zone_name: dict[str, dict[str, dict]] = {}
    for entry in master_items:
        zone = str(entry.get("zoneCode") or "").strip().upper()
        if not zone:
            continue
        by_zone_code.setdefault(zone, {})[str(entry.get("parameterCode") or "").strip().upper()] = entry
        by_zone_name.setdefault(zone, {})[str(entry.get("parameterName") or "").strip().upper()] = entry

    result: list[dict] = []
    request_zone_code = ""
    for index, item in enumerate(items, start=1):
        zone_code = str(item.get("zoneCode") or "").strip().upper()
        if not zone_code:
            raise ValueError(f"Zone is required on row {index} for MFG2.")
        if zone_code not in MFG2_ZONE_OPTIONS:
            raise ValueError(f"Zone '{zone_code}' is invalid on row {index}.")
        if allowed_zones_for_model and zone_code not in allowed_zones_for_model:
            allowed_text = ", ".join(sorted(allowed_zones_for_model))
            raise ValueError(
                f"Zone '{zone_code}' is not allowed for {normalized_model_family} (allowed: {allowed_text}) on row {index}."
            )
        if not request_zone_code:
            request_zone_code = zone_code
        elif zone_code != request_zone_code:
            raise ValueError(
                f"MFG2 รองรับ 1 request ต่อ 1 zone เท่านั้น (row 1 = {request_zone_code}, row {index} = {zone_code})."
            )

        parameter_code = str(item.get("parameterCode") or "").strip().upper()
        parameter_name = str(item.get("measurementParameter") or "").strip()

        master_entry = None
        if parameter_code:
            master_entry = by_zone_code.get(zone_code, {}).get(parameter_code)
        if not master_entry and parameter_name:
            master_entry = by_zone_name.get(zone_code, {}).get(parameter_name.upper())

        if not master_entry:
            raise ValueError(
                f"Parameter '{parameter_name or parameter_code or '-'}' is not allowed for {zone_code} zone "
                f"({normalized_model_family}) on row {index}."
            )

        requires_special_detail = bool(master_entry.get("requiresSpecialDetail"))
        special_test_detail = str(item.get("specialTestDetail") or "").strip()
        if requires_special_detail and not special_test_detail:
            raise ValueError(f"Special test detail is required on row {index}.")

        result.append(
            {
                **item,
                "zoneCode": zone_code,
                "zoneLabel": str(master_entry.get("zoneLabel") or f"{zone_code} ZONE").strip(),
                "parameterCode": str(master_entry.get("parameterCode") or parameter_code or "").strip(),
                "measurementParameter": str(master_entry.get("parameterName") or parameter_name or "").strip(),
                "specialTestDetail": special_test_detail,
                "unit": str(master_entry.get("defaultUnit") or item.get("unit") or "pcs").strip() or "pcs",
            }
        )

    return result


def _cleanup_stale_qr_lock(lock: MeasurementActiveQrLock | None) -> None:
    if not lock:
        return
    measurement = MeasurementRequest.query.get(lock.request_id)
    if not measurement:
        db.session.delete(lock)
        db.session.flush()
        return
    if not _is_measurement_qr_active(measurement):
        db.session.delete(lock)
        db.session.flush()


def _is_receive_terminal_flow(measurement: MeasurementRequest | None) -> bool:
    if not measurement:
        return False
    flow_type = (measurement.flow_type or "").strip().lower()
    requester_section = (measurement.requester_section or "").strip().upper()
    if flow_type == "keep_sample":
        return True
    if requester_section == "MFG2" and flow_type == "special":
        return True
    return False


def _is_mfg1_normal_flow(measurement: MeasurementRequest | None) -> bool:
    if not measurement:
        return False
    return (
        (measurement.requester_section or "").strip().upper() == "MFG1"
        and (measurement.flow_type or "").strip().lower() == "normal"
    )


def _is_measurement_qr_active(measurement: MeasurementRequest | None) -> bool:
    if not measurement:
        return False
    status = (measurement.status or "").strip().lower()
    if status not in ACTIVE_MEASUREMENT_STATUSES:
        return False
    if _is_receive_terminal_flow(measurement) and status == "receive":
        return False
    return True


def _acquire_active_qr_lock(*, measurement: MeasurementRequest, qr_key: str, qr_raw: str) -> dict | None:
    normalized_key = (qr_key or "").strip().upper()
    if not normalized_key:
        return {"message": "QR code key is empty.", "conflictDocNo": None}

    existing = MeasurementActiveQrLock.query.filter_by(qr_key=normalized_key).first()
    if existing:
        _cleanup_stale_qr_lock(existing)
        existing = MeasurementActiveQrLock.query.filter_by(qr_key=normalized_key).first()
        if existing:
            other = MeasurementRequest.query.get(existing.request_id)
            if other:
                return {
                    "message": f"QR code นี้มีงานค้างอยู่แล้ว: {other.doc_no}",
                    "conflictDocNo": other.doc_no,
                }
            return {"message": "QR code นี้มีงานค้างอยู่แล้ว", "conflictDocNo": None}

    lock = MeasurementActiveQrLock(
        measurement=measurement,
        request_id=measurement.id,
        qr_key=normalized_key,
        qr_raw=(qr_raw or "").strip(),
    )
    db.session.add(lock)
    return None


def _release_active_qr_lock(measurement: MeasurementRequest) -> None:
    if not measurement or not measurement.id:
        return
    MeasurementActiveQrLock.query.filter_by(request_id=measurement.id).delete(synchronize_session=False)


def _find_active_measurement_by_qr(qr_code_tag: str):
    qr_key = _build_qr_key(qr_code_tag)
    if not qr_key:
        return None

    lock = MeasurementActiveQrLock.query.filter_by(qr_key=qr_key).first()
    if lock:
        measurement = MeasurementRequest.query.get(lock.request_id)
        if _is_measurement_qr_active(measurement):
            return measurement
        _cleanup_stale_qr_lock(lock)

    parsed = _parse_qr_code_tag(qr_code_tag)
    text_candidates = []
    for candidate in (parsed.get("raw"), parsed.get("normalized"), qr_code_tag):
        text_value = str(candidate or "").strip()
        if text_value and text_value.casefold() not in {entry.casefold() for entry in text_candidates}:
            text_candidates.append(text_value)

    candidates = (
        MeasurementRequest.query.filter(MeasurementRequest.status.in_(tuple(ACTIVE_MEASUREMENT_STATUSES)))
        .filter(
            or_(
                MeasurementRequest.qr_key == qr_key,
                MeasurementRequest.sample_qr == parsed.get("raw"),
                MeasurementRequest.sample_qr == parsed.get("normalized"),
            )
        )
        .order_by(MeasurementRequest.created_at.desc())
        .all()
    )
    if not candidates:
        return None

    for candidate in candidates:
        if _is_measurement_qr_active(candidate):
            return candidate

    generated_qr_clauses = (
        _build_exact_text_match_clauses(MeasurementRequest.new_qr_code, text_candidates)
        + _build_exact_text_match_clauses(MeasurementRequest.qa_sample_qr, text_candidates)
        + _build_exact_text_match_clauses(MeasurementRequest.sample_qr, text_candidates)
    )
    if generated_qr_clauses:
        generated_candidates = (
            MeasurementRequest.query.filter(MeasurementRequest.status.in_(tuple(ACTIVE_MEASUREMENT_STATUSES)))
            .filter(or_(*generated_qr_clauses))
            .order_by(MeasurementRequest.created_at.desc())
            .all()
        )
        for candidate in generated_candidates:
            if _is_measurement_qr_active(candidate):
                return candidate

    payload_candidate = _match_measurement_from_payload(parsed)
    if payload_candidate and _is_measurement_qr_active(payload_candidate):
        return payload_candidate
    return None


def _parse_bool(value):
    if isinstance(value, bool):
        return value
    if value is None:
        return None
    text_value = str(value).strip().lower()
    if text_value in {"true", "yes", "y", "1"}:
        return True
    if text_value in {"false", "no", "n", "0"}:
        return False
    return None


def _parse_measurement_items(
    raw_items,
    require_sample_return: bool = False,
    require_transfer: bool = False,
    require_remark: bool = False,
):
    if raw_items is None:
        return []

    parsed = raw_items
    if isinstance(raw_items, str):
        text_value = raw_items.strip()
        if not text_value:
            return []
        try:
            parsed = json.loads(text_value)
        except json.JSONDecodeError as error:
            raise ValueError(f"Invalid items payload: {error}") from error

    if not isinstance(parsed, list):
        raise ValueError("Items payload must be an array.")

    normalized = []
    for index, entry in enumerate(parsed, start=1):
        if not isinstance(entry, dict):
            raise ValueError("Each item must be an object.")

        parameter = str(
            entry.get("measurementParameter")
            or entry.get("parameter")
            or entry.get("measurement_type")
            or ""
        ).strip()
        if not parameter:
            raise ValueError(f"Measurement parameter is required on row {index}.")

        sample_qty_raw = entry.get("sampleQty", entry.get("sampleQuantity"))
        try:
            sample_qty = int(sample_qty_raw)
        except (TypeError, ValueError):
            raise ValueError(f"Sample quantity must be a positive number on row {index}.")
        if sample_qty <= 0:
            raise ValueError(f"Sample quantity must be greater than 0 on row {index}.")

        unit = str(entry.get("unit") or "pcs").strip() or "pcs"
        remark = str(entry.get("remark") or "").strip()
        sample_return = _parse_bool(entry.get("sampleReturn"))
        tp_transfer_data = str(entry.get("tpTransferData") or entry.get("tpTransfer") or "").strip()
        zone_code = str(entry.get("zoneCode") or "").strip().upper()
        zone_label = str(entry.get("zoneLabel") or "").strip()
        process_code = str(entry.get("processCode") or entry.get("process") or "").strip()
        parameter_code = str(entry.get("parameterCode") or "").strip()
        special_test_detail = str(entry.get("specialTestDetail") or "").strip()

        if zone_code and not zone_label and zone_code in MFG2_ZONE_OPTIONS:
            zone_label = f"{zone_code} ZONE"

        if require_remark and not remark:
            raise ValueError(f"Remark is required on row {index}.")
        if require_sample_return and sample_return is None:
            raise ValueError(f"Sample return is required on row {index}.")
        if require_transfer and not tp_transfer_data:
            raise ValueError(f"TP Transfer is required on row {index}.")

        normalized.append(
            {
                "sequenceNo": int(entry.get("sequenceNo") or index),
                "zoneCode": zone_code,
                "zoneLabel": zone_label,
                "processCode": process_code,
                "parameterCode": parameter_code,
                "measurementParameter": parameter,
                "specialTestDetail": special_test_detail,
                "sampleQty": sample_qty,
                "unit": unit,
                "remark": remark,
                "sampleReturn": sample_return,
                "tpTransferData": tp_transfer_data,
            }
        )

    return normalized


def _load_measurement_items(measurement: MeasurementRequest) -> list[dict]:
    raw_items = measurement.measurement_parameters
    items = []
    if raw_items:
        try:
            items = _parse_measurement_items(raw_items)
        except ValueError:
            items = []

    if items:
        return items

    if measurement.measurement_type:
        return [
            {
                "sequenceNo": 1,
                "zoneCode": "",
                "zoneLabel": "",
                "processCode": "",
                "parameterCode": "",
                "measurementParameter": measurement.measurement_type,
                "specialTestDetail": "",
                "sampleQty": measurement.sample_quantity or 1,
                "unit": measurement.unit or "pcs",
                "remark": measurement.remark or "",
                "sampleReturn": measurement.sample_return,
                "tpTransferData": measurement.tp_transfer_data or "",
            }
        ]

    return []


def _store_measurement_items(measurement: MeasurementRequest, items: list[dict]) -> None:
    measurement.measurement_parameters = json.dumps(items, ensure_ascii=False)
    measurement.measurement_type = ", ".join(
        [item.get("measurementParameter", "") for item in items if item.get("measurementParameter")]
    )
    measurement.sample_quantity = sum(int(item.get("sampleQty") or 0) for item in items)
    measurement.unit = (items[0].get("unit") if items else measurement.unit) or "pcs"


def _build_mammos_qr_code(measurement: MeasurementRequest, items: list[dict]) -> str:
    if (measurement.flow_type or "").strip().lower() == "keep_sample":
        first_item = items[0] if items else {}
        first_field = measurement.part_code or ""
        if _normalize_keep_sample_part(first_field) != "J-NHK":
            first_field = re.sub(r"[^0-9]", "", measurement.line_no or "") or (measurement.line_no or "")

        payload = "|".join(
            [
                first_field,
                measurement.model or "",
                measurement.version or "",
                str(first_item.get("remark") or measurement.remark or "").strip(),
                measurement.qa_area or "",
                measurement.lot_number or "",
            ]
        )
        return payload[:180]

    if (measurement.requester_section or "").strip().upper() == "MFG2":
        jig_note_parts = []
        if measurement.laser_jig:
            jig_note_parts.append(f"Jig No.{measurement.laser_jig}")
        if measurement.bg_jig:
            jig_note_parts.append(f"BG.{measurement.bg_jig}")
        jig_note = " ".join(jig_note_parts)
        payload_parts = [
            measurement.lot_number or "",
            measurement.qa_machine or "",
            measurement.model or "",
            measurement.version or "",
            measurement.qa_inspector or "",
            "SPC Alarm",
            jig_note,
            "",
            "",
            "",
        ]
        payload = f"{payload_parts[0]}||" + "|".join(payload_parts[1:])
        return payload[:180]

    notes = ",".join(item.get("measurementParameter", "") for item in items if item.get("measurementParameter"))
    payload = "|".join(
        [
            measurement.lot_number or "",
            measurement.qa_machine or "",
            measurement.model or "",
            measurement.version or "",
            measurement.qa_inspector or "",
            notes,
        ]
    )
    return payload[:180]


@measurement_bp.route("/dashboard", methods=["GET"])
def measurement_dashboard():
    limit = request.args.get("limit", type=int) or 100
    current_user = _get_request_user()
    visible_section = _resolve_visible_measurement_section(current_user)
    try:
        data = measurement_service.get_dashboard(limit=limit, requester_section=visible_section)
        return jsonify(data), 200
    except MeasurementServiceError as error:
        current_app.logger.error("Failed to load measurement dashboard: %s", error)
        return jsonify({"status": "error", "message": str(error)}), 500


@measurement_bp.route("/health", methods=["GET"])
def measurement_health():
    try:
        total = MeasurementRequest.query.count()
        pending = MeasurementRequest.query.filter(
            ~MeasurementRequest.status.in_(("closed", "manager_approved", "manager_rejected"))
        ).count()
        latest = (
            MeasurementRequest.query.order_by(MeasurementRequest.updated_at.desc().nullslast())
            .with_entities(MeasurementRequest.updated_at)
            .first()
        )
        report_health_status("measurement", True, backlog=int(pending or 0))
        return (
            jsonify(
                {
                    "status": "ok",
                    "requests": total,
                    "backlog": int(pending or 0),
                    "latestUpdate": latest.updated_at.isoformat() if latest and latest.updated_at else None,
                }
            ),
            200,
        )
    except Exception as error:
        current_app.logger.error("Measurement health check failed: %s", error)
        report_health_status("measurement", False)
        return jsonify({"status": "error", "message": str(error)}), 500


@measurement_bp.route("", methods=["GET"])
def list_measurements():
    status_param = request.args.get("status", "").strip()
    role_param = _normalize_role(request.args.get("role"))
    current_role = (request.args.get("currentRole") or "").strip().lower()
    search = (request.args.get("search") or "").strip()
    limit = request.args.get("limit", type=int)

    current_user = _get_request_user()
    if current_user:
        role_param = role_param or _normalize_role(current_user.role)

    query = MeasurementRequest.query
    query = _apply_measurement_visibility(query, current_user)

    if status_param:
        statuses = [part.strip() for part in status_param.split(",") if part.strip()]
        if statuses:
            query = query.filter(MeasurementRequest.status.in_(statuses))
    elif role_param in QA_ACTION_ROLES:
        query = query.filter(MeasurementRequest.status.in_(["pending", "receive", "return", "closed"]))
    elif role_param in {"tp_line", "store"}:
        query = query.filter(MeasurementRequest.status.in_(["receive", "return", "closed"]))
    elif role_param in {"qa_manager", "qa_mgr"}:
        query = query.filter(MeasurementRequest.status.in_(["qa_completed", "manager_approved", "manager_rejected"]))
    elif role_param == "requester" and current_user:
        query = query.filter(MeasurementRequest.requester_email == current_user.email)

    if current_role:
        query = query.filter(MeasurementRequest.current_role == current_role)

    if search:
        like_term = f"%{search}%"
        query = query.filter(
            or_(
                MeasurementRequest.doc_no.ilike(like_term),
                MeasurementRequest.requester_name.ilike(like_term),
                MeasurementRequest.requester_section.ilike(like_term),
                MeasurementRequest.model.ilike(like_term),
                MeasurementRequest.line_no.ilike(like_term),
                MeasurementRequest.process.ilike(like_term),
                MeasurementRequest.lot_number.ilike(like_term),
                MeasurementRequest.sample_qr.ilike(like_term),
                MeasurementRequest.qr_key.ilike(like_term),
                MeasurementRequest.status.ilike(like_term),
            )
        )

    query = query.options(selectinload(MeasurementRequest.history_entries))
    query = query.order_by(MeasurementRequest.created_at.desc())
    query = query.limit(min(int(limit), 500) if limit else 100)

    records = [_serialize_measurement(item) for item in query.all()]
    summary = _build_summary()

    return jsonify({"items": records, "summary": summary}), 200


@measurement_bp.route("/request", methods=["POST"])
def submit_request():
    user, error = _require_user("submit")
    if error:
        return error

    form = request.form
    errors = {}

    qr_code_tag = (form.get("qrCodeTag") or form.get("sampleQr") or "").strip()
    process = (form.get("process") or "OQA").strip().upper()
    lot_number = (form.get("lotNo") or form.get("lotNumber") or "").strip()
    requester_name = (form.get("requesterName") or "").strip()
    requester_section = (form.get("requesterSection") or form.get("department") or "").strip().upper()
    plant = (form.get("plant") or requester_section or "MFG1").strip().upper()
    flow_type = (form.get("flowType") or "normal").strip().lower().replace(" ", "_")
    form_remark = (form.get("remark") or form.get("purpose") or "").strip()
    zone_code = (form.get("zoneCode") or "").strip().upper()
    sample_set = (form.get("sampleSet") or "").strip()
    lot_type = _normalize_lot_type(form.get("lotType") or "")
    laser_jig = (form.get("laserJig") or "").strip()
    bg_jig = (form.get("bgJig") or "").strip()
    pvi_name = (form.get("pviName") or "").strip()
    part_code = _normalize_keep_sample_part(form.get("partCode") or form.get("part") or "")

    raw_items = form.get("items")
    if not raw_items:
        fallback_parameter = (form.get("measurementType") or "").strip()
        fallback_qty = form.get("sampleQuantity")
        fallback_unit = (form.get("unit") or "pcs").strip() or "pcs"
        fallback_item = []
        if fallback_parameter:
            fallback_item.append(
                {
                    "sequenceNo": 1,
                    "measurementParameter": fallback_parameter,
                    "sampleQty": fallback_qty,
                    "unit": fallback_unit,
                    "remark": form_remark,
                }
            )
        raw_items = fallback_item

    items = []
    try:
        if raw_items not in (None, "", []):
            items = _parse_measurement_items(raw_items, require_remark=(requester_section != "MFG2"))
    except ValueError as parse_error:
        errors["items"] = str(parse_error)
        items = []

    if not qr_code_tag:
        errors["qrCodeTag"] = "QR code tag is required."
    if requester_section != "MFG2" and not process:
        errors["process"] = "Process is required."
    if requester_section != "MFG2" and process and PROCESS_OPTIONS and process not in PROCESS_OPTIONS:
        errors["process"] = "Process is invalid."
    if not lot_number:
        errors["lotNo"] = "Lot no. is required."
    if not requester_name:
        errors["requesterName"] = "Requester name is required."
    if not requester_section:
        errors["requesterSection"] = "Requester section is required."
    elif requester_section not in REQUESTER_SECTION_OPTIONS:
        errors["requesterSection"] = "Requester section must be MFG1 or MFG2."
    if requester_section != "MFG2" and not items:
        errors["items"] = "At least one measurement item is required."

    qr_data = _parse_qr_code_tag(qr_code_tag)
    qr_key = _build_qr_key(qr_code_tag)
    line_no = (form.get("lineNo") or qr_data["lineNo"] or "").strip()
    model = (form.get("model") or qr_data["model"] or "").strip()
    version = (form.get("version") or qr_data["version"] or "").strip()
    tag_no = (form.get("tagNo") or qr_data["tagNo"] or "").strip()
    inferred_model_family = _infer_measurement_model_family(model, version) if requester_section == "MFG2" else ""

    if not line_no:
        errors["lineNo"] = "Line no. is required from QR code."
    if not model:
        errors["model"] = "Model is required from QR code."
    if not tag_no:
        errors["tagNo"] = "Tag no. is required from QR code."
    if not qr_key:
        errors["qrCodeTag"] = "QR code tag format is invalid."

    if plant and plant not in MEASUREMENT_PLANTS:
        errors["plant"] = "Plant must be MFG1 or MFG2."
    if flow_type and flow_type not in MEASUREMENT_FLOW_TYPES:
        errors["flowType"] = "Flow type is invalid."

    if requester_section == "MFG1" and flow_type == "keep_sample":
        if not part_code:
            errors["partCode"] = "Part is required for MFG1 Keep sample."
        if items:
            first_item = items[0]
            item_qty = first_item.get("sampleQty", 1)
            item_remark = str(first_item.get("remark") or "").strip()
        else:
            item_qty = 1
            item_remark = form_remark
        try:
            item_qty = int(item_qty)
        except (TypeError, ValueError):
            errors["items"] = "Sample quantity must be a positive number."
            item_qty = 0
        if item_qty <= 0:
            errors["items"] = "Sample quantity must be greater than 0."

        items = [
            {
                "sequenceNo": 1,
                "zoneCode": "",
                "zoneLabel": "",
                "processCode": "",
                "parameterCode": "KEEP_SAMPLE",
                "measurementParameter": MFG1_KEEP_SAMPLE_PARAMETER,
                "specialTestDetail": "",
                "sampleQty": item_qty or 1,
                "unit": "pcs",
                "remark": item_remark,
                "sampleReturn": None,
                "tpTransferData": "",
            }
        ]

    if requester_section == "MFG2":
        if not inferred_model_family:
            errors["qrCodeTag"] = "ไม่สามารถ map Model family ของ MFG2 จาก QR code ได้"
        if not zone_code and items:
            zone_code = str(items[0].get("zoneCode") or "").strip().upper()
        if flow_type == "normal" and not lot_type:
            lot_type = _infer_mfg2_lot_type(lot_number)
        if not zone_code:
            errors["zoneCode"] = "Zone is required for MFG2."
        if flow_type == "normal":
            lot_validation = lot_pattern_service.validate(lot_number=lot_number, model_family=inferred_model_family)
            if not lot_validation.valid:
                errors["lotNo"] = lot_validation.message
            if not sample_set:
                errors["sampleSet"] = "Sample set is required for MFG2 Normal."
            if not lot_type:
                errors["lotType"] = "Lot type is required for MFG2 Normal."
            if not pvi_name:
                errors["pviName"] = "PVI name is required for MFG2 Normal."
            if not errors.get("items") and inferred_model_family and zone_code and sample_set and lot_type:
                try:
                    items = _build_mfg2_normal_request_items(
                        model_family=inferred_model_family,
                        zone_code=zone_code,
                        sample_set=sample_set,
                        lot_type=lot_type,
                        item_overrides=items,
                    )
                except ValueError as validation_error:
                    errors["items"] = str(validation_error)
        else:
            if lot_number.strip().lower() == "no lot":
                lot_number = "No lot"
            else:
                lot_validation = lot_pattern_service.validate(lot_number=lot_number, model_family=inferred_model_family)
                if not lot_validation.valid:
                    errors["lotNo"] = lot_validation.message
            if not items:
                errors["items"] = "At least one measurement item is required."
            elif inferred_model_family and zone_code:
                try:
                    items = _validate_mfg2_special_items(
                        items,
                        model_family=inferred_model_family,
                        zone_code=zone_code,
                    )
                except ValueError as validation_error:
                    errors["items"] = str(validation_error)
    elif not items:
        errors["items"] = "At least one measurement item is required."

    attachment_path, attachment_name = _save_file(request.files.get("attachment"), "requests")

    if errors:
        return jsonify({"message": "Validation failed", "errors": errors}), 400

    keep_sample_line_code = _build_keep_sample_line_code(part_code, line_no) if flow_type == "keep_sample" else ""
    doc_prefix = zone_code if requester_section == "MFG2" else None
    measurement = MeasurementRequest(
        doc_no=_generate_doc_no(
            process=process,
            line_no=line_no,
            tag_no=tag_no,
            prefix_code=doc_prefix,
            line_code_override=keep_sample_line_code or None,
        ),
        requester_name=requester_name,
        requester_email=user.email,
        plant=plant,
        flow_type=flow_type or "normal",
        process=process,
        line_no=line_no,
        model=model,
        version=version,
        tag_no=tag_no,
        zone_code=zone_code or None,
        sample_set=sample_set or None,
        lot_type=lot_type or None,
        laser_jig=laser_jig or None,
        bg_jig=bg_jig or None,
        pvi_name=pvi_name or None,
        part_code=part_code or None,
        requester_section=requester_section,
        department=requester_section,
        purpose=form_remark,
        part_number=model,
        lot_number=lot_number,
        sample_qr=qr_code_tag,
        qr_key=qr_key,
        remark=form_remark,
        unit=(items[0].get("unit") if items else "pcs") or "pcs",
        attachment_path=attachment_path,
        attachment_name=attachment_name,
        status="pending",
        current_role=_current_role_from_status("pending"),
    )
    _store_measurement_items(measurement, items)

    db.session.add(measurement)

    try:
        db.session.flush()
        lock_error = _acquire_active_qr_lock(measurement=measurement, qr_key=qr_key, qr_raw=qr_code_tag)
        if lock_error:
            db.session.rollback()
            conflict_message = lock_error.get("message") or "QR code นี้มีงานค้างอยู่แล้ว"
            return (
                jsonify(
                    {
                        "message": conflict_message,
                        "errors": {"qrCodeTag": conflict_message},
                        "conflictDocNo": lock_error.get("conflictDocNo"),
                    }
                ),
                409,
            )
        db.session.flush()
    except IntegrityError:
        db.session.rollback()
        normalized_qr_key = (qr_key or "").strip().upper()
        conflict_doc_no = None
        existing = MeasurementActiveQrLock.query.filter_by(qr_key=normalized_qr_key).first()
        if existing:
            other = MeasurementRequest.query.get(existing.request_id)
            if other:
                conflict_doc_no = other.doc_no
        if not conflict_doc_no and normalized_qr_key:
            active_other = (
                MeasurementRequest.query.filter(
                    MeasurementRequest.qr_key == normalized_qr_key,
                    MeasurementRequest.status.in_(tuple(ACTIVE_MEASUREMENT_STATUSES)),
                )
                .order_by(MeasurementRequest.created_at.desc())
                .first()
            )
            if active_other and _is_measurement_qr_active(active_other):
                conflict_doc_no = active_other.doc_no

        conflict_message = (
            f"QR code นี้มีงานค้างอยู่แล้ว: {conflict_doc_no}"
            if conflict_doc_no
            else "QR code นี้มีงานค้างอยู่แล้ว กรุณาใช้ QR อื่นหรือปิดงานเดิมก่อน"
        )
        return (
            jsonify(
                {
                    "message": conflict_message,
                    "errors": {"qrCodeTag": conflict_message},
                    "conflictDocNo": conflict_doc_no,
                }
            ),
            409,
        )

    _append_history(measurement, stage="requester", action="submitted", user=user, comment=form_remark)
    _notify_measurement(
        measurement,
        message=(
            f"New {measurement.requester_section or measurement.plant or 'measurement'} "
            f"{measurement.flow_type or 'normal'} request from {measurement.requester_name or measurement.requester_email}"
        ),
        roles=MEASUREMENT_QA_ROLES,
    )

    db.session.commit()

    record_audit_log(
        "measurement",
        "submit_request",
        actor_email=user.email,
        actor_role=user.role,
        actor_name=user.name,
        reference=measurement.doc_no,
        description="Measurement request submitted",
        metadata={
            "plant": measurement.plant,
            "process": measurement.process,
            "lineNo": measurement.line_no,
            "lotNo": measurement.lot_number,
            "status": measurement.status,
            "modelFamily": inferred_model_family or None,
        },
    )

    return (
        jsonify(
            {
                "message": "Measurement request submitted",
                "document": _serialize_measurement(measurement),
            }
        ),
        201,
    )


@measurement_bp.route("/qa", methods=["POST"])
def measurement_qa_action():
    user, error = _require_user()
    if error:
        return error

    role_key = _normalize_role(user.role)
    form = request.form

    action = (form.get("action") or "").strip().lower().replace(" ", "_")
    if not action:
        # backward-compatible fallback
        legacy_status = (form.get("status") or "").strip().lower().replace(" ", "_")
        if legacy_status in {"completed", "qa_completed", "done", "closed"}:
            action = "update"
        elif legacy_status:
            action = "receive"

    if action not in {"receive", "update", "close"}:
        return jsonify({"message": "Action must be one of receive, update, close."}), 400

    identifier = (form.get("docNo") or form.get("requestId") or "").strip()
    if not identifier:
        return jsonify({"message": "Request document number is required."}), 400

    measurement = _find_measurement(identifier)
    if not measurement:
        return jsonify({"message": "Measurement request not found."}), 404

    if action == "receive":
        if role_key not in QA_ACTION_ROLES:
            return jsonify({"message": "You are not authorized to perform QA receive."}), 403
        if (measurement.status or "").strip().lower() not in QA_RECEIVE_ALLOWED_STATUSES:
            return jsonify({"message": "Document is not in Pending status."}), 409

        qa_machine = (form.get("qaMc") or form.get("qaMachine") or "").strip()
        qa_inspector = (form.get("qaInspector") or "").strip()
        receive_by = (form.get("receiveBy") or form.get("receive_by") or "").strip()
        qa_area = (form.get("qaArea") or form.get("area") or "").strip()
        qa_sample_qr = (form.get("qaSampleQr") or form.get("qa_sample_qr") or "").strip() or measurement.sample_qr

        errors = {}
        is_keep_sample = (measurement.flow_type or "").strip().lower() == "keep_sample"
        is_mfg2_special = (
            (measurement.requester_section or "").strip().upper() == "MFG2"
            and (measurement.flow_type or "").strip().lower() == "special"
        )
        is_receive_terminal = _is_receive_terminal_flow(measurement)
        if is_keep_sample:
            if not qa_area:
                errors["qaArea"] = "Area is required for MFG1 Keep sample."
        else:
            if not qa_machine:
                errors["qaMc"] = "QA M/C is required."
            if not qa_inspector:
                errors["qaInspector"] = "QA Inspector is required."

        incoming_items = form.get("items")
        items = _load_measurement_items(measurement)
        if incoming_items:
            try:
                items = _parse_measurement_items(incoming_items)
            except ValueError as parse_error:
                errors["items"] = str(parse_error)

        if not errors and (measurement.requester_section or "").strip().upper() == "MFG2":
            model_family = _infer_measurement_model_family(measurement.model, measurement.version)
            try:
                if (measurement.flow_type or "").strip().lower() == "normal":
                    items = _build_mfg2_normal_request_items(
                        model_family=model_family,
                        zone_code=measurement.zone_code or "",
                        sample_set=measurement.sample_set or "",
                        lot_type=measurement.lot_type or "",
                        item_overrides=items,
                    )
                else:
                    items = _validate_mfg2_special_items(
                        items,
                        model_family=model_family,
                        zone_code=measurement.zone_code or "",
                    )
            except ValueError as validation_error:
                errors["items"] = str(validation_error)

        if errors:
            return jsonify({"message": "Validation failed", "errors": errors}), 400

        now = datetime.utcnow()
        measurement.qa_machine = qa_machine
        measurement.qa_inspector = qa_inspector
        measurement.receive_by = receive_by or None
        measurement.qa_area = qa_area or measurement.qa_area
        measurement.qa_sample_qr = qa_sample_qr
        measurement.qa_received_at = now
        measurement.qa_started_at = measurement.qa_started_at or now
        measurement.qa_status = "receive"
        measurement.status = "receive"
        measurement.current_role = "closed" if is_receive_terminal else _current_role_from_status("receive")
        measurement.updated_at = now

        _store_measurement_items(measurement, items)
        measurement.new_qr_code = _build_mammos_qr_code(measurement, items)

        if is_receive_terminal:
            measurement.closed_at = now
            _release_active_qr_lock(measurement)

        _append_history(measurement, stage="qa", action="receive", user=user, comment=qa_area or qa_machine)

        if measurement.requester_email:
            _notify_measurement(
                measurement,
                message=(
                    "QA has received your keep sample."
                    if is_keep_sample
                    else "QA has received your special measurement request."
                    if is_mfg2_special
                    else "QA has received your sample and started processing."
                ),
                extra_emails=[measurement.requester_email],
            )

        db.session.commit()

        record_audit_log(
            "measurement",
            "qa_receive",
            actor_email=user.email,
            actor_role=user.role,
            actor_name=user.name,
            reference=measurement.doc_no,
            description="QA received sample",
            metadata={"status": measurement.status, "qaMachine": measurement.qa_machine},
        )

        return jsonify({"message": "QA receive recorded", "document": _serialize_measurement(measurement)}), 200

    if action == "update":
        if role_key not in QA_UPDATE_ROLES:
            return jsonify({"message": "You are not authorized to update transfer data."}), 403
        if (measurement.flow_type or "").strip().lower() == "keep_sample":
            return jsonify({"message": "MFG1 Keep sample จบงานที่ขั้น Receive ไม่มีขั้น Update เพิ่มเติม"}), 409
        if (
            (measurement.requester_section or "").strip().upper() == "MFG2"
            and (measurement.flow_type or "").strip().lower() == "special"
        ):
            return jsonify({"message": "MFG2 Special จบงานที่ขั้น Receive ไม่มีขั้น Update เพิ่มเติม"}), 409
        if (measurement.status or "").strip().lower() not in QA_UPDATE_ALLOWED_STATUSES:
            return jsonify({"message": "Document must be in Receive or Return status."}), 409

        incoming_items = form.get("items")
        if not incoming_items:
            return jsonify({"message": "Items payload is required."}), 400

        try:
            items = _parse_measurement_items(incoming_items, require_sample_return=True, require_transfer=True)
        except ValueError as parse_error:
            return jsonify({"message": str(parse_error)}), 400

        if (measurement.requester_section or "").strip().upper() == "MFG2":
            model_family = _infer_measurement_model_family(measurement.model, measurement.version)
            try:
                if (measurement.flow_type or "").strip().lower() == "normal":
                    items = _build_mfg2_normal_request_items(
                        model_family=model_family,
                        zone_code=measurement.zone_code or "",
                        sample_set=measurement.sample_set or "",
                        lot_type=measurement.lot_type or "",
                        item_overrides=items,
                    )
                else:
                    items = _validate_mfg2_special_items(
                        items,
                        model_family=model_family,
                        zone_code=measurement.zone_code or "",
                    )
            except ValueError as validation_error:
                return jsonify({"message": str(validation_error)}), 400

        now = datetime.utcnow()
        receive_by = (form.get("receiveBy") or form.get("receive_by") or "").strip()
        if _is_mfg1_normal_flow(measurement) and not receive_by:
            return jsonify({"message": "Validation failed", "errors": {"receiveBy": "Receive by is required for MFG1 Normal."}}), 400
        if receive_by:
            measurement.receive_by = receive_by

        _store_measurement_items(measurement, items)

        any_return = any(item.get("sampleReturn") is True for item in items)
        transfer_values = sorted({item.get("tpTransferData") for item in items if item.get("tpTransferData")})

        measurement.sample_return = any_return
        measurement.tp_transfer_data = ", ".join(transfer_values)
        measurement.qa_status = "updated"
        measurement.updated_at = now

        if any_return:
            measurement.status = "return"
            measurement.current_role = _current_role_from_status("return")
            history_action = "return_updated"
        else:
            measurement.status = "closed"
            measurement.current_role = _current_role_from_status("closed")
            measurement.closed_at = now
            _release_active_qr_lock(measurement)
            history_action = "closed_no_return"

        _append_history(measurement, stage="tp_transfer", action=history_action, user=user, comment=measurement.tp_transfer_data)

        if measurement.requester_email:
            _notify_measurement(
                measurement,
                message=(
                    "Sample return has been updated and is waiting requester confirmation."
                    if any_return
                    else "Sample return update is complete and the document is closed."
                ),
                extra_emails=[measurement.requester_email],
            )

        db.session.commit()

        record_audit_log(
            "measurement",
            "tp_transfer_update",
            actor_email=user.email,
            actor_role=user.role,
            actor_name=user.name,
            reference=measurement.doc_no,
            description="TP transfer update saved",
            metadata={"status": measurement.status, "sampleReturn": measurement.sample_return},
        )

        return jsonify({"message": "Transfer update saved", "document": _serialize_measurement(measurement)}), 200

    # action == close
    if role_key not in CLOSE_ACTION_ROLES:
        return jsonify({"message": "You are not authorized to close this document."}), 403
    if (measurement.flow_type or "").strip().lower() == "keep_sample":
        return jsonify({"message": "MFG1 Keep sample ไม่มีขั้น Close เพิ่มเติมหลัง Receive"}), 409
    if (
        (measurement.requester_section or "").strip().upper() == "MFG2"
        and (measurement.flow_type or "").strip().lower() == "special"
    ):
        return jsonify({"message": "MFG2 Special ไม่มีขั้น Close เพิ่มเติมหลัง Receive"}), 409
    if (measurement.status or "").strip().lower() not in CLOSE_ALLOWED_STATUSES:
        return jsonify({"message": "Document must be in Return or Closed status before final close update."}), 409

    judgment_data = (form.get("judgmentData") or "").strip()
    data_receiver = (form.get("dataReceiver") or "").strip()

    errors = {}
    if not judgment_data:
        errors["judgmentData"] = "Judgment DATA is required."
    elif judgment_data not in JUDGMENT_DATA_OPTIONS:
        errors["judgmentData"] = "Judgment DATA is invalid."

    if _is_mfg1_normal_flow(measurement) and not data_receiver:
        errors["dataReceiver"] = "Data receiver is required."

    if errors:
        return jsonify({"message": "Validation failed", "errors": errors}), 400

    now = datetime.utcnow()
    measurement.judgment_data = judgment_data
    measurement.data_receiver = data_receiver or None
    measurement.status = "closed"
    measurement.current_role = _current_role_from_status("closed")
    measurement.qa_status = "closed"
    measurement.closed_at = now
    measurement.updated_at = now
    _release_active_qr_lock(measurement)

    _append_history(
        measurement,
        stage="requester",
        action="closed",
        user=user,
        comment=" | ".join(part for part in [judgment_data, data_receiver] if part),
    )

    db.session.commit()

    record_audit_log(
        "measurement",
        "requester_close",
        actor_email=user.email,
        actor_role=user.role,
        actor_name=user.name,
        reference=measurement.doc_no,
        description="Requester closed measurement request",
        metadata={"status": measurement.status, "judgmentData": measurement.judgment_data},
    )

    return jsonify({"message": "Document closed", "document": _serialize_measurement(measurement)}), 200


@measurement_bp.route("/approval", methods=["POST"])
def manager_approval():
    # Legacy endpoint kept for backward compatibility only.
    user, error = _require_user("approve")
    if error:
        return error

    payload = request.get_json() or {}
    identifier = (payload.get("docNo") or payload.get("requestId") or "").strip()
    if not identifier:
        return jsonify({"message": "Request document number is required."}), 400

    decision = (payload.get("decision") or "").strip().lower()
    if decision not in {"approved", "rejected"}:
        return jsonify({"message": "Decision must be either 'approved' or 'rejected'."}), 400

    measurement = _find_measurement(identifier)
    if not measurement:
        return jsonify({"message": "Measurement request not found."}), 404

    if measurement.status != "qa_completed":
        return jsonify({"message": "Legacy manager approval is available only for qa_completed status."}), 409

    measurement.manager_decision = decision
    measurement.manager_comment = (payload.get("comment") or "").strip()
    measurement.manager_decided_at = datetime.utcnow()
    measurement.status = f"manager_{decision}"
    measurement.current_role = _current_role_from_status(measurement.status)
    measurement.updated_at = measurement.manager_decided_at
    _release_active_qr_lock(measurement)

    _append_history(
        measurement,
        stage="qa_manager",
        action=f"manager_{decision}",
        user=user,
        comment=measurement.manager_comment,
    )

    if measurement.requester_email:
        message = "Your measurement request has been approved." if decision == "approved" else "Your measurement request has been rejected."
        _notify_measurement(measurement, message=message, extra_emails=[measurement.requester_email])

    db.session.commit()

    return jsonify({"message": f"Request {decision}", "document": _serialize_measurement(measurement)}), 200


@measurement_bp.route("/lookup-by-qr", methods=["GET"])
def measurement_lookup_by_qr():
    user, error = _require_user()
    if error:
        return error

    qr_code_tag = (request.args.get("qrCodeTag") or request.args.get("qr") or "").strip()
    if not qr_code_tag:
        return jsonify({"message": "QR code tag is required."}), 400

    measurement = _find_active_measurement_by_qr(qr_code_tag)
    if not measurement:
        return jsonify({"message": "ไม่พบงานที่ยังเปิดอยู่สำหรับ QR นี้"}), 404

    record_audit_log(
        "measurement",
        "lookup_by_qr",
        actor_email=user.email,
        actor_role=user.role,
        actor_name=user.name,
        reference=measurement.doc_no,
        description="Measurement request opened by QR scan",
        metadata={"status": measurement.status, "qrKey": measurement.qr_key},
    )

    db.session.commit()
    return jsonify({"document": _serialize_measurement(measurement)}), 200


@measurement_bp.route("/mfg2-normal-formula", methods=["GET"])
def measurement_mfg2_normal_formula():
    user, error = _require_user()
    if error:
        return error

    model_family = (request.args.get("modelFamily") or "").strip()
    zone_code = (request.args.get("zoneCode") or "").strip().upper()
    model = (request.args.get("model") or "").strip()
    version = (request.args.get("version") or "").strip()
    sample_set = (request.args.get("sampleSet") or "").strip()
    lot_type = _normalize_lot_type(request.args.get("lotType") or "")
    lot_number = (request.args.get("lotNo") or request.args.get("lotNumber") or "").strip()

    inferred_model_family = _infer_measurement_model_family(model, version) if (model or version) else ""
    if not model_family and inferred_model_family:
        model_family = inferred_model_family

    if not model_family:
        return jsonify({"message": "Model family is required."}), 400
    inferred_lot_type = _infer_mfg2_lot_type(lot_number)
    if not lot_type:
        lot_type = inferred_lot_type

    available_zones = _get_mfg2_normal_formula_zones(model_family)
    payload = (
        _serialize_mfg2_normal_formula(model_family=model_family, zone_code=zone_code)
        if zone_code
        else {
            "sourceFile": _load_mfg2_normal_formula_catalog().get("sourceFile") or "",
            "modelFamily": model_family,
            "zoneCode": "",
            "sampleSets": [],
            "lotTypes": ["LOT_4", "LOT_9"],
            "items": [],
            "grouped": {},
        }
    )
    if lot_number:
        payload["lotValidation"] = lot_pattern_service.validate(
            lot_number=lot_number,
            model_family=model_family,
        ).to_dict()
    payload["availableZones"] = available_zones
    payload["allowedZones"] = available_zones or _sort_mfg2_zones(_get_allowed_mfg2_zones_for_model_family(model_family))
    payload["requestedBy"] = user.email
    payload["inferredModelFamily"] = inferred_model_family or None
    payload["suggestedLotType"] = inferred_lot_type or None

    if zone_code and sample_set and lot_type:
        try:
            payload["generatedItems"] = _build_mfg2_normal_request_items(
                model_family=model_family,
                zone_code=zone_code,
                sample_set=sample_set,
                lot_type=lot_type,
                item_overrides=[],
            )
        except ValueError as error:
            payload["generatedItems"] = []
            payload["generationError"] = str(error)

    if zone_code and not payload.get("items"):
        return (
            jsonify(
                {
                    **payload,
                    "message": f"ไม่พบสูตร MFG2 Normal สำหรับ {model_family} / {zone_code}",
                }
            ),
            404,
        )

    return jsonify(payload), 200


@measurement_bp.route("/mfg2-special-options", methods=["GET"])
def measurement_mfg2_special_options():
    user, error = _require_user()
    if error:
        return error

    payload = _load_mfg2_special_manual_options()
    return jsonify(
        {
            "sourceFile": payload.get("sourceFile") or "",
            "zones": _sort_mfg2_zones(payload.get("zones") or []),
            "processes": payload.get("processes") or [],
            "measurementParameters": payload.get("measurementParameters") or [],
            "requestedBy": user.email,
        }
    ), 200


@measurement_bp.route("/pvi-options", methods=["GET"])
def measurement_pvi_options():
    user, error = _require_user()
    if error:
        return error

    plant = (request.args.get("plant") or "MFG2").strip().upper()
    zone_code = (request.args.get("zoneCode") or "").strip().upper()
    model_family = (request.args.get("modelFamily") or "").strip()
    model = (request.args.get("model") or "").strip()
    version = (request.args.get("version") or "").strip()

    inferred_model_family = _infer_measurement_model_family(model, version) if (model or version) else ""
    if not model_family and inferred_model_family:
        model_family = inferred_model_family

    query = MeasurementRequest.query.filter(MeasurementRequest.pvi_name.isnot(None))
    query = query.filter(MeasurementRequest.pvi_name != "")
    if plant:
        query = query.filter(MeasurementRequest.plant == plant)
    if zone_code:
        query = query.filter(MeasurementRequest.zone_code == zone_code)

    if model_family:
        query = query.filter(
            or_(
                MeasurementRequest.model.ilike(f"%{model_family.split()[0]}%"),
                MeasurementRequest.part_number.ilike(f"%{model_family.split()[0]}%"),
            )
        )

    file_payload = _load_pvi_name_list()
    file_options = [str(item or "").strip() for item in file_payload.get("items", []) if str(item or "").strip()]
    db_options = [str(row.pvi_name or "").strip() for row in query.limit(200).all() if str(row.pvi_name or "").strip()]
    options = sorted({*file_options, *db_options})

    return jsonify(
        {
            "items": options,
            "plant": plant,
            "zoneCode": zone_code or None,
            "modelFamily": model_family or None,
            "inferredModelFamily": inferred_model_family or None,
            "requestedBy": user.email,
            "source": "pvi_name_list+measurement_requests",
            "sourceFile": file_payload.get("sourceFile") or None,
        }
    ), 200


@measurement_bp.route("/master-parameters", methods=["GET"])
def measurement_master_parameters():
    user, error = _require_user()
    if error:
        return error

    plant = (request.args.get("plant") or "MFG2").strip().upper()
    model_family = (request.args.get("modelFamily") or "").strip()
    zone_code = (request.args.get("zoneCode") or "").strip().upper()
    include_inactive = (request.args.get("includeInactive") or "").strip().lower() in {"1", "true", "yes"}
    model = (request.args.get("model") or "").strip()
    version = (request.args.get("version") or "").strip()

    inferred_model_family = _infer_measurement_model_family(model, version) if (model or version) else ""
    if not model_family and inferred_model_family:
        model_family = inferred_model_family
    allowed_zones = sorted(_get_allowed_mfg2_zones_for_model_family(model_family or inferred_model_family))

    query = MeasurementParameterMaster.query
    if plant:
        query = query.filter(MeasurementParameterMaster.plant == plant)
    if model_family:
        query = query.filter(MeasurementParameterMaster.model_family == model_family)
    if zone_code:
        query = query.filter(MeasurementParameterMaster.zone_code == zone_code)
    if not include_inactive:
        query = query.filter(MeasurementParameterMaster.active.is_(True))

    rows = (
        query.order_by(
            MeasurementParameterMaster.model_family.asc(),
            MeasurementParameterMaster.zone_code.asc(),
            MeasurementParameterMaster.sort_order.asc(),
            MeasurementParameterMaster.parameter_name.asc(),
        ).all()
    )

    source = "database"
    if not rows and plant == "MFG2":
        fallback_rows = []
        for row in MFG2_MASTER_FALLBACK_ROWS:
            if row.get("plant") != "MFG2":
                continue
            if model_family and row.get("modelFamily") != model_family:
                continue
            if zone_code and (row.get("zoneCode") or "").upper() != zone_code:
                continue
            if not include_inactive and not row.get("active", True):
                continue
            fallback_rows.append(dict(row))
        if fallback_rows:
            source = "fallback"
            payload = {
                "items": fallback_rows,
                "modelFamilies": sorted({row["modelFamily"] for row in fallback_rows if row.get("modelFamily")}),
                "zones": sorted({row["zoneCode"] for row in fallback_rows if row.get("zoneCode")}),
                "grouped": {},
            }
            for item in fallback_rows:
                payload["grouped"].setdefault(item["modelFamily"], {}).setdefault(item["zoneCode"], []).append(item)
            return jsonify(
                {
                    **payload,
                    "plant": plant,
                    "modelFamily": model_family or None,
                    "inferredModelFamily": inferred_model_family or None,
                    "allowedZones": allowed_zones,
                    "source": source,
                    "requestedBy": user.email,
                }
            ), 200

    payload = _serialize_measurement_master_rows(rows)
    return jsonify(
        {
            **payload,
            "plant": plant,
            "modelFamily": model_family or None,
            "inferredModelFamily": inferred_model_family or None,
            "allowedZones": allowed_zones,
            "source": source,
            "requestedBy": user.email,
        }
    ), 200


@measurement_bp.route("/<string:identifier>", methods=["GET"])
def measurement_detail(identifier: str):
    current_user = _get_request_user()
    measurement = _find_measurement(identifier)
    if not measurement:
        return jsonify({"message": "Measurement request not found."}), 404
    if not _can_access_measurement(current_user, measurement):
        return jsonify({"message": "You do not have permission to access this measurement request."}), 403

    return jsonify({"document": _serialize_measurement(measurement)}), 200


@measurement_bp.route("/<string:identifier>/qa-file", methods=["GET"])
def download_qa_file(identifier: str):
    current_user = _get_request_user()
    measurement = _find_measurement(identifier)
    if not measurement:
        return jsonify({"message": "Measurement request not found."}), 404
    if not _can_access_measurement(current_user, measurement):
        return jsonify({"message": "You do not have permission to access this measurement file."}), 403
    return _serve_measurement_file(measurement.qa_file_path, measurement.qa_file_name)


@measurement_bp.route("/<string:identifier>/attachment", methods=["GET"])
def download_request_attachment(identifier: str):
    current_user = _get_request_user()
    measurement = _find_measurement(identifier)
    if not measurement:
        return jsonify({"message": "Measurement request not found."}), 404
    if not _can_access_measurement(current_user, measurement):
        return jsonify({"message": "You do not have permission to access this attachment."}), 403
    return _serve_measurement_file(measurement.attachment_path, measurement.attachment_name)


@measurement_bp.before_app_request
def _prepare_measurement_schema():
    _ensure_measurement_schema()


def _ensure_measurement_schema() -> None:
    global _SCHEMA_READY, _TABLE_MISSING
    if _SCHEMA_READY:
        return

    engine = db.get_engine()
    inspector = inspect(engine)

    if not inspector.has_table("measurement_requests"):
        if not _TABLE_MISSING:
            current_app.logger.warning("measurement_requests table missing; run migrations to create it.")
            _TABLE_MISSING = True
        return

    _TABLE_MISSING = False

    required_columns = {
        "requester_email": "VARCHAR(120)",
        "plant": "VARCHAR(20)",
        "flow_type": "VARCHAR(40)",
        "process": "VARCHAR(40)",
        "line_no": "VARCHAR(20)",
        "model": "VARCHAR(120)",
        "version": "VARCHAR(80)",
        "tag_no": "VARCHAR(40)",
        "zone_code": "VARCHAR(20)",
        "sample_set": "VARCHAR(40)",
        "lot_type": "VARCHAR(20)",
        "laser_jig": "VARCHAR(40)",
        "bg_jig": "VARCHAR(40)",
        "pvi_name": "VARCHAR(120)",
        "part_code": "VARCHAR(40)",
        "unit": "VARCHAR(20)",
        "requester_section": "VARCHAR(120)",
        "measurement_parameters": "TEXT",
        "remark": "TEXT",
        "sample_qr": "VARCHAR(180)",
        "qa_sample_qr": "VARCHAR(180)",
        "new_qr_code": "VARCHAR(180)",
        "qa_machine": "VARCHAR(120)",
        "qa_inspector": "VARCHAR(120)",
        "qa_area": "VARCHAR(120)",
        "qa_received_at": "TIMESTAMP",
        "sample_return": "BOOLEAN",
        "tp_transfer_data": "TEXT",
        "judgment_data": "VARCHAR(120)",
        "data_receiver": "VARCHAR(120)",
        "closed_at": "TIMESTAMP",
        "qr_key": "VARCHAR(220)",
    }

    columns = {col["name"] for col in inspector.get_columns("measurement_requests")}
    with engine.begin() as connection:
        for column_name, ddl_type in required_columns.items():
            if column_name not in columns:
                connection.execute(text(f"ALTER TABLE measurement_requests ADD COLUMN {column_name} {ddl_type}"))

    if not inspector.has_table("measurement_active_qr"):
        MeasurementActiveQrLock.__table__.create(bind=engine, checkfirst=True)
        inspector = inspect(engine)

    measurement_master_columns = {
        "plant": "VARCHAR(20)",
        "model_family": "VARCHAR(120)",
        "zone_code": "VARCHAR(20)",
        "zone_label": "VARCHAR(120)",
        "parameter_code": "VARCHAR(60)",
        "parameter_name": "VARCHAR(120)",
        "sort_order": "INTEGER",
        "active": "BOOLEAN",
        "requires_special_detail": "BOOLEAN",
        "default_unit": "VARCHAR(20)",
        "default_qty": "INTEGER",
        "require_remark": "BOOLEAN",
        "source_file": "VARCHAR(255)",
        "note": "TEXT",
        "created_at": "TIMESTAMP",
        "updated_at": "TIMESTAMP",
    }
    if not inspector.has_table("measurement_parameter_master"):
        MeasurementParameterMaster.__table__.create(bind=engine, checkfirst=True)
        inspector = inspect(engine)
    else:
        master_columns = {col["name"] for col in inspector.get_columns("measurement_parameter_master")}
        with engine.begin() as connection:
            for column_name, ddl_type in measurement_master_columns.items():
                if column_name not in master_columns:
                    connection.execute(
                        text(f"ALTER TABLE measurement_parameter_master ADD COLUMN {column_name} {ddl_type}")
                    )
        inspector = inspect(engine)

    active_indexes = inspector.get_indexes("measurement_active_qr")
    has_qr_key_unique = any(
        index.get("unique") and (index.get("column_names") or []) == ["qr_key"]
        for index in active_indexes
    )
    has_request_unique = any(
        index.get("unique") and (index.get("column_names") or []) == ["request_id"]
        for index in active_indexes
    )

    with engine.begin() as connection:
        if not has_qr_key_unique:
            connection.execute(
                text("CREATE UNIQUE INDEX IF NOT EXISTS ix_measurement_active_qr_qr_key ON measurement_active_qr (qr_key)")
            )
        if not has_request_unique:
            connection.execute(
                text(
                    "CREATE UNIQUE INDEX IF NOT EXISTS ix_measurement_active_qr_request_id ON measurement_active_qr (request_id)"
                )
            )
        connection.execute(
            text(
                "CREATE INDEX IF NOT EXISTS ix_measurement_parameter_master_lookup "
                "ON measurement_parameter_master (plant, model_family, zone_code, active, sort_order)"
            )
        )
        connection.execute(
            text(
                "CREATE UNIQUE INDEX IF NOT EXISTS ux_measurement_parameter_master_key "
                "ON measurement_parameter_master (plant, model_family, zone_code, parameter_code)"
            )
        )

    try:
        _seed_measurement_parameter_master_defaults()
    except Exception as error:
        current_app.logger.warning("Failed to seed measurement parameter master defaults: %s", error)
        db.session.rollback()

    _SCHEMA_READY = True
