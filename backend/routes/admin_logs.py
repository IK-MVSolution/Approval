from datetime import datetime, timedelta
from io import BytesIO

from flask import Blueprint, jsonify, request, send_file
from sqlalchemy import func
from openpyxl import Workbook

from extensions import db
from models import AuditLog
from routes.auth import token_required

admin_logs_bp = Blueprint("admin_logs", __name__)


def _serialize_log(entry: AuditLog) -> dict:
    payload = entry.to_dict()
    return payload


def _apply_filters(query, params: dict[str, str]):
    module = (params.get("module") or "").strip()
    if module:
        query = query.filter(AuditLog.module == module)

    search = (params.get("search") or "").strip().lower()
    if search:
        like = f"%{search}%"
        query = query.filter(
            func.lower(AuditLog.description).like(like)
            | func.lower(AuditLog.reference).like(like)
            | func.lower(AuditLog.actor_email).like(like)
            | func.lower(AuditLog.action).like(like)
        )

    start = (params.get("start") or "").strip()
    if start:
        try:
            start_dt = datetime.fromisoformat(start)
            query = query.filter(AuditLog.created_at >= start_dt)
        except ValueError:
            pass

    end = (params.get("end") or "").strip()
    if end:
        try:
            end_dt = datetime.fromisoformat(end) + timedelta(days=1)
            query = query.filter(AuditLog.created_at < end_dt)
        except ValueError:
            pass

    return query


@admin_logs_bp.route("/api/admin/logs", methods=["GET"])
@token_required
def list_logs(current_user):
    if current_user.role != "admin":
        return jsonify({"error": "Unauthorized"}), 403

    page = max(int(request.args.get("page", 1)), 1)
    page_size = min(max(int(request.args.get("page_size", 25)), 1), 200)

    query = _apply_filters(AuditLog.query, request.args)

    total = query.count()
    logs = (
        query.order_by(AuditLog.created_at.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
        .all()
    )

    modules = [
        row[0]
        for row in db.session.query(AuditLog.module)
        .distinct()
        .order_by(AuditLog.module.asc())
        .all()
        if row[0]
    ]

    return jsonify(
        {
            "items": [_serialize_log(log) for log in logs],
            "total": total,
            "modules": modules,
        }
    )


@admin_logs_bp.route("/api/admin/logs/export", methods=["GET"])
@token_required
def export_logs(current_user):
    if current_user.role != "admin":
        return jsonify({"error": "Unauthorized"}), 403

    query = _apply_filters(AuditLog.query, request.args)
    logs = query.order_by(AuditLog.created_at.desc()).limit(5000).all()

    workbook = Workbook()
    sheet = workbook.active
    sheet.title = "Audit Logs"

    headers = [
        "Timestamp",
        "Module",
        "Action",
        "Actor Email",
        "Actor Role",
        "Actor Name",
        "Reference",
        "Description",
    ]
    sheet.append(headers)

    for log in logs:
        sheet.append(
            [
                log.created_at.strftime("%Y-%m-%d %H:%M:%S") if log.created_at else "",
                log.module or "",
                log.action or "",
                log.actor_email or "",
                log.actor_role or "",
                log.actor_name or "",
                log.reference or "",
                log.description or "",
            ]
        )

    output = BytesIO()
    workbook.save(output)
    output.seek(0)

    filename = f"audit-log-{datetime.utcnow().strftime('%Y%m%d-%H%M%S')}.xlsx"

    return send_file(
        output,
        as_attachment=True,
        download_name=filename,
        mimetype="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    )
