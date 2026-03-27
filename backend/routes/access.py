from __future__ import annotations

from io import BytesIO
import os
from typing import Any, Dict, List, Tuple

from flask import Blueprint, jsonify, request
from openpyxl import load_workbook
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from werkzeug.security import generate_password_hash

from extensions import db
from models import FlowAccessRule, User
from routes.auth import token_required
from utils.flow_access import FLOW_CATALOG, has_flow_access, list_user_flow_access

access_bp = Blueprint("access", __name__)

_ALLOWED_SYSTEM_ROLES = {"requester", "approver", "reviewer"}
_HEADER_ALIASES = {
    "employeeid": "employee_id",
    "empid": "employee_id",
    "idemployee": "employee_id",
    "fullname": "full_name",
    "name": "full_name",
    "section": "section",
    "position": "position",
    "roleinsystem": "system_role",
    "systemrole": "system_role",
    "role": "system_role",
    "responsibility": "responsibility",
    "email": "email",
    "e-mail": "email",
    "mail": "email",
    "remark": "remark",
}
_REQUIRED_HEADERS = {"full_name", "position", "system_role", "responsibility", "email"}
DEFAULT_IMPORTED_PASSWORD = os.getenv("IMPORT_DEFAULT_PASSWORD", "123456")


def _clean_text(value: Any) -> str:
    return " ".join(str(value or "").strip().split())


def _normalize_header(value: Any) -> str:
    if value is None:
        return ""
    text = str(value).strip().lower().replace("_", "").replace(" ", "")
    return _HEADER_ALIASES.get(text, "")


def _normalize_role(value: Any) -> str:
    role = str(value or "").strip().lower()
    if role in {"requester", "requestor", "requster"}:
        return "requester"
    if role == "approver":
        return "approver"
    if role == "reviewer":
        return "reviewer"
    return ""


def _scan_header_row(sheet) -> Tuple[int | None, Dict[int, str]]:
    header_row_index = None
    header_map: Dict[int, str] = {}
    max_scan = min(sheet.max_row or 0, 20)
    for row_idx in range(1, max_scan + 1):
        cells = [sheet.cell(row=row_idx, column=col_idx).value for col_idx in range(1, (sheet.max_column or 0) + 1)]
        candidate_map: Dict[int, str] = {}
        for i, cell in enumerate(cells):
            normalized = _normalize_header(cell)
            if normalized:
                candidate_map[i] = normalized
        if _REQUIRED_HEADERS.issubset(set(candidate_map.values())):
            header_row_index = row_idx
            header_map = candidate_map
            break
    return header_row_index, header_map


def _load_rows_from_sheet(sheet, *, employee_id_required: bool = False) -> Tuple[List[Dict[str, Any]], List[str]]:
    header_row_index, header_map = _scan_header_row(sheet)

    if not header_row_index:
        return [], [
            "Cannot find expected header row. Required columns: Full Name, Position, Role in System, Responsibility, E-mail. Optional columns: Employee ID, Section",
        ]

    rows: List[Dict[str, Any]] = []
    errors: List[str] = []

    for row_idx in range(header_row_index + 1, (sheet.max_row or 0) + 1):
        row_payload: Dict[str, Any] = {}
        for col_index, field in header_map.items():
            row_payload[field] = sheet.cell(row=row_idx, column=col_index + 1).value

        values = [str(v).strip() for v in row_payload.values() if v is not None and str(v).strip()]
        if not values:
            continue

        employee_id = str(row_payload.get("employee_id") or "").strip()
        full_name = _clean_text(row_payload.get("full_name"))
        section = _clean_text(row_payload.get("section"))
        position = _clean_text(row_payload.get("position"))
        role = _normalize_role(row_payload.get("system_role"))
        raw_role = _clean_text(row_payload.get("system_role"))
        responsibility = _clean_text(row_payload.get("responsibility"))
        email = _clean_text(row_payload.get("email")).lower()

        # Ignore template/example rows
        no_val = str(sheet.cell(row=row_idx, column=1).value or "").strip().lower()
        if no_val == "example":
            continue

        row_errors = []
        if employee_id_required and not employee_id:
            row_errors.append("Employee ID is required")
        if not full_name:
            row_errors.append("Full Name is required")
        if not position:
            row_errors.append("Position is required")
        if role not in _ALLOWED_SYSTEM_ROLES:
            row_errors.append("Role in System must be Requester/Approver/Reviewer")
        if not responsibility:
            row_errors.append("Responsibility is required")
        if not email or "@" not in email:
            row_errors.append("Valid E-mail is required")

        if row_errors:
            errors.append(f"Row {row_idx}: {'; '.join(row_errors)}")
            continue

        rows.append(
            {
                "employee_id": employee_id or None,
                "full_name": full_name,
                "section": section,
                "position": position,
                "system_role": role,
                "raw_system_role": raw_role,
                "responsibility": responsibility,
                "email": email,
                "row_index": row_idx,
            }
        )

    return rows, errors


def _load_rows_from_excel(raw_bytes: bytes) -> Tuple[List[Dict[str, Any]], List[str]]:
    workbook = load_workbook(filename=BytesIO(raw_bytes), data_only=True)
    sheet = workbook.active
    return _load_rows_from_sheet(sheet, employee_id_required=False)


def _apply_system_role_to_access(rule: FlowAccessRule, system_role: str, flow_key: str = "") -> None:
    normalized = _normalize_role(system_role)
    normalized_flow_key = str(flow_key or "").strip()
    rule.system_role = normalized or None
    rule.can_view = True
    rule.can_request = normalized == "requester" or (
        normalized_flow_key == "internal-change" and normalized == "approver"
    )
    rule.can_approve = normalized == "approver"


@access_bp.get("/my")
@token_required
def my_access(current_user):
    return jsonify({"flows": list_user_flow_access(current_user)}), 200


@access_bp.get("/catalog")
@token_required
def access_catalog(current_user):
    _ = current_user
    return jsonify({"flows": FLOW_CATALOG}), 200


@access_bp.get("/rules")
@token_required
def list_rules(current_user):
    if (current_user.role or "").lower() != "admin":
        return jsonify({"error": "Access denied"}), 403

    flow_key = (request.args.get("flowKey") or "").strip()

    query = FlowAccessRule.query.filter_by(active=True)
    if flow_key:
        query = query.filter_by(flow_key=flow_key)

    rules = query.order_by(FlowAccessRule.flow_key.asc(), FlowAccessRule.id.asc()).all()
    return jsonify({"rules": [rule.to_dict() for rule in rules]}), 200


@access_bp.post("/rules")
@token_required
def create_or_update_rule(current_user):
    if (current_user.role or "").lower() != "admin":
        return jsonify({"error": "Access denied"}), 403

    payload = request.get_json() or {}
    flow_key = (payload.get("flowKey") or "").strip()
    user_id = payload.get("userId")

    if not flow_key:
        return jsonify({"error": "flowKey is required"}), 400
    if not isinstance(user_id, int):
        return jsonify({"error": "userId must be an integer"}), 400

    user = User.query.get(user_id)
    if not user:
        return jsonify({"error": "User not found"}), 404

    rule = FlowAccessRule.query.filter_by(flow_key=flow_key, user_id=user_id).first()
    if not rule:
        rule = FlowAccessRule(flow_key=flow_key, user_id=user_id)
        db.session.add(rule)

    system_role = _normalize_role(payload.get("systemRole"))
    if system_role:
        _apply_system_role_to_access(rule, system_role, flow_key)
    else:
        rule.can_view = bool(payload.get("canView", True))
        rule.can_request = bool(payload.get("canRequest", False))
        rule.can_approve = bool(payload.get("canApprove", False))

    rule.responsibility = (payload.get("responsibility") or "").strip() or None
    rule.active = bool(payload.get("active", True))

    db.session.commit()
    return jsonify({"rule": rule.to_dict()}), 200


@access_bp.delete("/rules/<int:rule_id>")
@token_required
def delete_rule(current_user, rule_id: int):
    if (current_user.role or "").lower() != "admin":
        return jsonify({"error": "Access denied"}), 403

    rule = FlowAccessRule.query.get(rule_id)
    if not rule:
        return jsonify({"error": "Rule not found"}), 404

    db.session.delete(rule)
    db.session.commit()
    return jsonify({"message": "Rule deleted"}), 200


@access_bp.get("/users")
@token_required
def list_users_for_access(current_user):
    if (current_user.role or "").lower() != "admin":
        return jsonify({"error": "Access denied"}), 403

    users = User.query.order_by(User.name.asc()).all()
    return jsonify(
        {
            "users": [
                {
                    "id": u.id,
                    "employeeId": u.employee_id,
                    "fullName": u.name,
                    "section": u.department,
                    "position": u.position,
                    "roleInSystem": u.system_role,
                    "department": u.department,
                    "email": u.email,
                }
                for u in users
            ]
        }
    ), 200


@access_bp.delete("/users/<int:user_id>")
@token_required
def delete_user_for_access(current_user, user_id: int):
    if (current_user.role or "").lower() != "admin":
        return jsonify({"error": "Access denied"}), 403

    user = User.query.get(user_id)
    if not user:
        return jsonify({"error": "User not found"}), 404

    rules = FlowAccessRule.query.filter_by(user_id=user.id).all()
    removed_rules = len(rules)
    for rule in rules:
        db.session.delete(rule)
    db.session.commit()

    try:
        db.session.delete(user)
        db.session.commit()
        return (
            jsonify(
                {
                    "deletedUser": True,
                    "removedRules": removed_rules,
                    "message": "User and related flow access rules deleted",
                }
            ),
            200,
        )
    except IntegrityError:
        db.session.rollback()
        return (
            jsonify(
                {
                    "deletedUser": False,
                    "removedRules": removed_rules,
                    "message": "User is referenced by other records. Flow access rules were removed only.",
                }
            ),
            200,
        )


@access_bp.post("/users/manual")
@token_required
def create_or_update_manual_user(current_user):
    if (current_user.role or "").lower() != "admin":
        return jsonify({"error": "Access denied"}), 403

    payload = request.get_json() or {}

    employee_id = str(payload.get("employeeId") or "").strip()
    full_name = str(payload.get("fullName") or "").strip()
    section = str(payload.get("section") or payload.get("department") or "").strip()
    position = str(payload.get("position") or "").strip()
    email = str(payload.get("email") or "").strip().lower()
    responsibility = str(payload.get("responsibility") or "").strip()
    system_role = _normalize_role(payload.get("systemRole"))
    flow_keys_raw = payload.get("flowKeys") or []

    if not employee_id:
        return jsonify({"error": "employeeId is required"}), 400
    if not full_name:
        return jsonify({"error": "fullName is required"}), 400
    if not position:
        return jsonify({"error": "position is required"}), 400
    if not email or "@" not in email:
        return jsonify({"error": "Valid email is required"}), 400
    if system_role not in _ALLOWED_SYSTEM_ROLES:
        return jsonify({"error": "systemRole must be requester/approver/reviewer"}), 400
    if not responsibility:
        return jsonify({"error": "responsibility is required"}), 400
    if not isinstance(flow_keys_raw, list) or len(flow_keys_raw) == 0:
        return jsonify({"error": "flowKeys must be a non-empty array"}), 400

    flow_keys = []
    for item in flow_keys_raw:
        key = str(item or "").strip()
        if key and key not in flow_keys:
            flow_keys.append(key)

    if not flow_keys:
        return jsonify({"error": "At least one valid flow key is required"}), 400

    known_flow_keys = {item["key"] for item in FLOW_CATALOG}
    unknown_flows = [key for key in flow_keys if key not in known_flow_keys]
    if unknown_flows:
        return jsonify({"error": f"Unknown flow keys: {', '.join(unknown_flows)}"}), 400

    user_by_employee = User.query.filter_by(employee_id=employee_id).first()
    user_by_email = User.query.filter(func.lower(User.email) == email).first()
    if user_by_employee and user_by_email and user_by_employee.id != user_by_email.id:
        return (
            jsonify(
                {
                    "error": "Conflict: employeeId and email belong to different users",
                    "employeeUserId": user_by_employee.id,
                    "emailUserId": user_by_email.id,
                }
            ),
            409,
        )

    user = user_by_employee or user_by_email
    created_user = False
    created_rules = 0
    updated_rules = 0

    try:
        if not user:
            user = User(
                employee_id=employee_id,
                name=full_name,
                email=email,
                department=section or None,
                position=position,
                system_role=system_role,
                role=system_role,
                password_hash=generate_password_hash(DEFAULT_IMPORTED_PASSWORD),
                must_change_password=True,
            )
            db.session.add(user)
            db.session.flush()
            created_user = True
        else:
            user.employee_id = employee_id
            user.name = full_name
            user.email = email
            user.department = section or None
            user.position = position
            user.system_role = system_role
            if not user.role:
                user.role = system_role
            if not user.password_hash:
                user.password_hash = generate_password_hash(DEFAULT_IMPORTED_PASSWORD)
                user.must_change_password = True

        for flow_key in flow_keys:
            rule = FlowAccessRule.query.filter_by(flow_key=flow_key, user_id=user.id).first()
            if not rule:
                rule = FlowAccessRule(flow_key=flow_key, user_id=user.id)
                db.session.add(rule)
                created_rules += 1
            else:
                updated_rules += 1
            _apply_system_role_to_access(rule, system_role, flow_key)
            rule.responsibility = responsibility
            rule.active = True

        db.session.commit()
    except SQLAlchemyError as exc:
        db.session.rollback()
        return jsonify({"error": f"Database error: {exc.__class__.__name__}"}), 400

    return (
        jsonify(
            {
                "user": {
                    "id": user.id,
                    "employeeId": user.employee_id,
                    "fullName": user.name,
                    "section": user.department,
                    "position": user.position,
                    "email": user.email,
                    "systemRole": user.system_role,
                },
                "summary": {
                    "createdUser": created_user,
                    "createdRules": created_rules,
                    "updatedRules": updated_rules,
                    "selectedFlows": flow_keys,
                },
                "defaultPasswordPolicy": {
                    "enabled": True,
                    "mustChangeOnFirstLogin": True,
                },
            }
        ),
        200,
    )


@access_bp.post("/import/<string:flow_key>")
@token_required
def import_flow_matrix(current_user, flow_key: str):
    if (current_user.role or "").lower() != "admin":
        return jsonify({"error": "Access denied"}), 403

    known_flow = any(item["key"] == flow_key for item in FLOW_CATALOG)
    if not known_flow:
        return jsonify({"error": f"Unknown flowKey: {flow_key}"}), 400

    upload = request.files.get("file")
    if not upload or not upload.filename:
        return jsonify({"error": "file is required (xlsx)"}), 400

    dry_run = str(request.args.get("dryRun", "0")).strip().lower() in {"1", "true", "yes"}
    replace_mode = str(request.args.get("replace", "1")).strip().lower() in {"1", "true", "yes"}

    try:
        rows, parse_errors = _load_rows_from_excel(upload.read())
    except Exception as exc:
        return jsonify({"error": f"Cannot read Excel file: {exc}"}), 400
    if parse_errors and not rows:
        return jsonify({"error": "Invalid template", "details": parse_errors}), 400
    if not rows:
        return (
            jsonify(
                {
                    "error": "No valid data rows found in uploaded file",
                    "details": parse_errors
                    or [
                        "Please add at least one data row below the header (not Example row).",
                        "Required fields: Full Name, Position, Role in System, Responsibility, E-mail",
                        "Optional fields: Employee ID, Section",
                        "Role in System must be Requester, Approver, or Reviewer",
                    ],
                }
            ),
            400,
        )

    touched_user_ids: set[int] = set()
    created_users = 0
    updated_users = 0
    created_rules = 0
    updated_rules = 0

    try:
        for row in rows:
            employee_id = row["employee_id"] or None
            email = row["email"]

            user = None
            if employee_id:
                user = User.query.filter_by(employee_id=employee_id).first()
            if not user:
                user = User.query.filter(func.lower(User.email) == email).first()

            if not user:
                user = User(
                    employee_id=employee_id,
                    name=row["full_name"],
                    email=email,
                    department=row.get("section"),
                    position=row["position"],
                    system_role=row["system_role"],
                    role=row["system_role"],
                    password_hash=generate_password_hash(DEFAULT_IMPORTED_PASSWORD),
                    must_change_password=True,
                )
                db.session.add(user)
                db.session.flush()
                created_users += 1
            else:
                if employee_id:
                    user.employee_id = employee_id
                user.name = row["full_name"]
                user.email = email
                if row.get("section"):
                    user.department = row.get("section")
                user.position = row["position"]
                user.system_role = row["system_role"]
                if not user.role:
                    user.role = row["system_role"]
                if not user.password_hash:
                    user.password_hash = generate_password_hash(DEFAULT_IMPORTED_PASSWORD)
                    user.must_change_password = True
                updated_users += 1

            touched_user_ids.add(user.id)

            rule = FlowAccessRule.query.filter_by(flow_key=flow_key, user_id=user.id).first()
            if not rule:
                rule = FlowAccessRule(flow_key=flow_key, user_id=user.id)
                db.session.add(rule)
                created_rules += 1
            else:
                updated_rules += 1

            _apply_system_role_to_access(rule, row["system_role"], flow_key)
            rule.responsibility = row["responsibility"]
            rule.active = True

        if replace_mode:
            stale_rules = (
                FlowAccessRule.query.filter_by(flow_key=flow_key)
                .filter(~FlowAccessRule.user_id.in_(touched_user_ids if touched_user_ids else {-1}))
                .all()
            )
            for stale in stale_rules:
                stale.active = False

        if dry_run:
            db.session.rollback()
        else:
            db.session.commit()
    except SQLAlchemyError as exc:
        db.session.rollback()
        return jsonify({"error": f"Database error during import: {exc.__class__.__name__}"}), 400

    return jsonify(
        {
            "flowKey": flow_key,
            "dryRun": dry_run,
            "replaceMode": replace_mode,
            "summary": {
                "parsedRows": len(rows),
                "createdUsers": created_users,
                "updatedUsers": updated_users,
                "createdRules": created_rules,
                "updatedRules": updated_rules,
                "errors": parse_errors,
            },
            "defaultPasswordPolicy": {
                "enabled": True,
                "mustChangeOnFirstLogin": True,
            },
        }
    ), 200


@access_bp.get("/check/<string:flow_key>")
@token_required
def check_flow_access(current_user, flow_key: str):
    return (
        jsonify(
            {
                "flowKey": flow_key,
                "canView": has_flow_access(current_user, flow_key, "view"),
                "canRequest": has_flow_access(current_user, flow_key, "request"),
                "canApprove": has_flow_access(current_user, flow_key, "approve"),
            }
        ),
        200,
    )
