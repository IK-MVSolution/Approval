import os
from datetime import datetime
import traceback

from flask import Blueprint, current_app, jsonify, render_template, request
from sqlalchemy import func

from models import db, ImportCleanRoom, User
from observability import report_health_status
from routes.auth import token_required
from utils.audit import record_audit_log
from utils.email_utils import schedule_email_notification
from utils.image_utils import normalize_image_data_url
from utils.runtime_urls import default_frontend_base_url
from modules.cleanroom import (
    CleanroomDashboardService,
    CleanroomRecordService,
    CleanroomServiceError,
)

cleanroom_bp = Blueprint("cleanroom", __name__)
record_service = CleanroomRecordService()
dashboard_service = CleanroomDashboardService()

FINAL_STATUSES = {"completed", "approved", "qa approved", "qa_mgr_approved", "rejected", "closed"}
_IMAGE_MAX_DIMENSION = 1600
_SIGNATURE_MAX_WIDTH = 600
_SIGNATURE_MAX_HEIGHT = 180


def _normalize_attachment(value):
    return normalize_image_data_url(value, max_width=_IMAGE_MAX_DIMENSION, max_height=_IMAGE_MAX_DIMENSION)


def _normalize_signature(value):
    return normalize_image_data_url(value, max_width=_SIGNATURE_MAX_WIDTH, max_height=_SIGNATURE_MAX_HEIGHT)


@cleanroom_bp.errorhandler(CleanroomServiceError)
def handle_cleanroom_service_error(error):
    current_app.logger.error("Cleanroom service failure: %s", error)
    return jsonify({"status": "error", "message": "Cleanroom module unavailable"}), 500

# ✅ Helper
def debug_log(data):
    print("📩 Received JSON:", data)


def _get_frontend_url() -> str:
    return (
        current_app.config.get("FRONTEND_URL")
        or current_app.config.get("FRONTEND_BASE_URL")
        or os.getenv("FRONTEND_URL")
        or os.getenv("FRONTEND_BASE_URL")
        or default_frontend_base_url()
    ).rstrip("/")


def _notify_roles(document, roles, subject, message, *, template_name=None):
    """Send email to users in specific roles."""
    if not roles:
        return
    users = User.query.filter(User.role.in_(roles)).all()
    if not users:
        return

    approval_link = f"{_get_frontend_url()}/forms/import-cleanroom"
    html_body = None
    if template_name:
        try:
            html_body = render_template(
                template_name,
                requester_name=document.requester_name,
                document=document,
                approval_link=approval_link,
            )
        except Exception as error:
            current_app.logger.warning("Render email template failed: %s", error)
            html_body = None

    for user in users:
        try:
            schedule_email_notification(
                to_email=user.email,
                subject=subject,
                body=f"{message}\n\nDoc: {document.doc_no}\nPart: {document.part_name}\nLink: {approval_link}",
                html_body=html_body,
            )
        except Exception as error:
            current_app.logger.warning("Failed to send cleanroom email to %s: %s", user.email, error)


def _notify_requester(document, subject, message):
    requester_email = (document.requester_email or "").strip()
    if not requester_email:
        current_app.logger.warning("Skip requester email because requester_email is missing for %s", document.doc_no)
        return
    link = f"{_get_frontend_url()}/forms/import-cleanroom"
    try:
        schedule_email_notification(
            to_email=requester_email,
            subject=subject,
            body=f"{message}\n\nDoc: {document.doc_no}\nPart: {document.part_name}\nStatus: {document.status}\nLink: {link}",
        )
    except Exception as error:
        current_app.logger.warning("Failed to notify requester %s: %s", requester_email, error)


# ✅ 1. Submit Form (Requester)
@cleanroom_bp.route("/submit", methods=["POST"])
def submit_cleanroom():
    data = request.get_json()
    print("📨 Requester Email in payload:", data.get("requester_email"))
    
    debug_log(data)

    try:
        status_value = data.get("status") or "chief_review"

        record = ImportCleanRoom(
            doc_no=data.get("doc_no"),
            issue_date=data.get("issue_date"),
            import_date=data.get("import_date"),
            part_name=data.get("part_name"),
            part_detail=data.get("part_detail"),
            reason=data.get("reason"),
            location=data.get("location"),
            photo=_normalize_attachment(data.get("photo")),
            remark=data.get("remark"),
            qa_result=data.get("qa_result"),
            qa_comment=data.get("qa_comment"),
            chief_comment=data.get("chief_comment"),
            mgr_comment=data.get("mgr_comment"),
            approve_comment=data.get("approve_comment"),
            sign_requester=_normalize_signature(data.get("sign_requester")),
            requester_name=data.get("requester_name"),
            requester_email=data.get("requester_email"),  # ✅ เพิ่มฟิลด์ email ผู้ยื่น
            sign_chief=_normalize_signature(data.get("sign_chief")),
            sign_mgr=_normalize_signature(data.get("sign_mgr")),
            sign_qa_staff=_normalize_signature(data.get("sign_qa_staff")),
            sign_qa_mgr=_normalize_signature(data.get("sign_qa_mgr")),
            status=status_value,
            created_at=datetime.utcnow(),
        )

        db.session.add(record)
        db.session.commit()
        record_audit_log(
            "cleanroom",
            "submit_request",
            actor_email=(record.requester_email or "").lower() or None,
            actor_name=record.requester_name,
            reference=record.doc_no,
            description="Submitted import clean room request",
            metadata={"status": record.status, "partName": record.part_name},
        )

        print(f"✅ Record saved successfully: {record.doc_no}")
        print(f"🧾 Status on submit: {status_value}")

        # 🧹 Clean requester_name ก่อนส่งอีเมล (กัน base64)
        requester_display = record.requester_name or record.sign_requester or "ผู้ยื่นแบบฟอร์ม"
        if "data:image" in requester_display:
            requester_display = "ผู้ยื่นแบบฟอร์ม"

        # 📧 แจ้ง Chief (เริ่มลำดับอนุมัติ)
        _notify_roles(
            record,
            ["chief"],
            subject=f"[NHK] Clean Room รอหัวหน้าพิจารณา ({record.doc_no})",
            message=f"{requester_display} ส่งคำขอ Clean Room รอหัวหน้าพิจารณา",
            template_name="email/cleanroom_request_notification.html",
        )
        _notify_requester(
            record,
            subject=f"[NHK] รับคำขอ Clean Room ({record.doc_no})",
            message="ระบบรับคำขอของคุณแล้ว กำลังรอหัวหน้าพิจารณา",
        )

        return jsonify({
            "status": "success",
            "message": f"Data saved successfully with status '{status_value}'"
        }), 200

    except Exception as e:
        db.session.rollback()
        print("❌ Error while saving:", str(e))
        print(traceback.format_exc())
        return jsonify({"status": "error", "message": str(e)}), 500


# ✅ 2. List All Records
@cleanroom_bp.route("/list", methods=["GET"])
def list_cleanroom():
    try:
        records = record_service.list_all()
        return jsonify(records), 200
    except CleanroomServiceError as error:
        current_app.logger.error("Failed to list cleanroom records: %s", error)
        raise
    except Exception as error:
        current_app.logger.exception("Unexpected error while listing cleanroom: %s", error)
        return jsonify({"status": "error", "message": str(error)}), 500


# ✅ 3. Pending QA
@cleanroom_bp.route("/pending", methods=["GET"])
def pending_cleanroom():
    try:
        records = record_service.list_pending()
        print(f"📋 Found {len(records)} pending QA records")
        return jsonify(records), 200
    except CleanroomServiceError as error:
        current_app.logger.error("Failed to load pending cleanroom records: %s", error)
        raise
    except Exception as error:
        current_app.logger.exception("Unexpected error while fetching pending QA: %s", error)
        return jsonify({"status": "error", "message": str(error)}), 500


@cleanroom_bp.route("/dashboard", methods=["GET"])
def cleanroom_dashboard():
    limit = request.args.get("limit", type=int) or 6
    try:
        dashboard = dashboard_service.get_dashboard(limit)
        return (
            jsonify(
                {
                    "summary": {
                        "total": dashboard.total,
                        "approved": dashboard.approved,
                        "rejected": dashboard.rejected,
                        "pending": dashboard.pending,
                    },
                    "records": dashboard.records,
                }
            ),
            200,
        )
    except CleanroomServiceError as error:
        current_app.logger.error("Failed to load cleanroom dashboard data: %s", error)
        raise
    except Exception as error:
        current_app.logger.exception("Unexpected dashboard error: %s", error)
        return jsonify({"status": "error", "message": str(error)}), 500


# ✅ 4. QA Update Result
@cleanroom_bp.route("/update/<int:id>", methods=["PUT"])
@token_required
def update_cleanroom(current_user, id):
    if current_user.role not in ["qa", "qa_head", "qa_mgr", "admin"]:
        return jsonify({"status": "error", "message": "Permission denied"}), 403

    data = request.get_json()
    print("🧾 QA Update Payload:", data)

    try:
        record = ImportCleanRoom.query.get(id)
        if not record:
            return jsonify({"status": "error", "message": "Record not found"}), 404

        record.qa_result = data.get("qa_result")
        record.qa_comment = data.get("qa_comment")
        qa_signature = data.get("sign_qa_staff") or getattr(current_user, "signature_image", None)
        if qa_signature:
            record.sign_qa_staff = _normalize_signature(qa_signature)
        if not record.sign_qa_staff:
            return jsonify({"status": "error", "message": "QA signature is required"}), 400
        record.status = data.get("status", "qa_mgr_review")
        record.updated_at = datetime.utcnow()

        db.session.commit()
        print(f"✅ QA updated record {id} successfully by {current_user.email}")
        record_audit_log(
            "cleanroom",
            "qa_update",
            actor_email=current_user.email,
            actor_role=current_user.role,
            actor_name=current_user.name,
            reference=record.doc_no,
            description="QA updated clean room request",
            metadata={
                "status": record.status,
                "qaResult": record.qa_result,
            },
        )

        # แจ้ง QA Manager ให้ดำเนินการขั้นต่อไป
        _notify_roles(
            record,
            ["qa_mgr"],
            subject=f"[NHK] Clean Room รอ QA Manager ({record.doc_no})",
            message="QA ตรวจสอบแล้ว กรุณา QA Manager ดำเนินการ",
        )

        # 🧹 Clean requester_name
        requester_display = record.requester_name or record.sign_requester or "ผู้ยื่นแบบฟอร์ม"
        if "data:image" in requester_display:
            requester_display = "ผู้ยื่นแบบฟอร์ม"

        # 📧 แจ้งผลกลับ requester
        requester_email = (record.requester_email or "").strip()
        if requester_email:
            print(f"📧 Sending QA result email to {requester_email}")
            schedule_email_notification(
                to_email=requester_email,
                subject=f"[NHK] ผลการตรวจสอบ QA ({record.doc_no})",
                body=(
                    f"เรียน {requester_display},\n\n"
                    f"เอกสารหมายเลข {record.doc_no} ได้รับการตรวจสอบเรียบร้อยแล้ว.\n"
                    f"สถานะ: {record.status}\n"
                    f"ผลการตรวจสอบ: {record.qa_result}\n"
                    f"ความคิดเห็น QA: {record.qa_comment}\n\n"
                    f"กรุณาเข้าสู่ระบบ NHK Approval System เพื่อตรวจสอบรายละเอียดเพิ่มเติม."
                ),
            )
        else:
            print(f"⚠️ No requester email on record for doc {record.doc_no}")

        return jsonify({"status": "success", "message": "QA review saved."}), 200

    except Exception as e:
        db.session.rollback()
        print("❌ Error while updating QA review:", str(e))
        print(traceback.format_exc())
        return jsonify({"status": "error", "message": str(e)}), 500


ACTION_DEFINITIONS = {
    "chief_forward": {
        "status": "manager_review",
        "fields": ["chief_comment", "sign_chief"],
        "allowed_roles": {"chief", "admin"},
        "notify_roles": ["manager"],
        "notify_message": "มีคำขอ Clean Room รอผู้จัดการอนุมัติ",
        "requester_message": "หัวหน้าพิจารณาแล้วและส่งต่อให้ผู้จัดการ",
    },
    "manager_forward": {
        "status": "qa_review",
        "fields": ["mgr_comment", "sign_mgr"],
        "allowed_roles": {"manager", "admin"},
        "notify_roles": ["qa_head", "qa"],
        "notify_message": "มีคำขอ Clean Room รอ QA/QA Head ตรวจสอบ",
        "requester_message": "ผู้จัดการส่งต่อคำขอให้ QA ตรวจสอบ",
    },
    "qa_review": {
        "status": "qa_mgr_review",
        "fields": ["qa_result", "qa_comment", "sign_qa_staff"],
        "allowed_roles": {"qa", "qa_head", "admin"},
        "notify_roles": ["qa_mgr"],
        "notify_message": "มีคำขอ Clean Room รอ QA Manager อนุมัติ",
        "requester_message": "QA ตรวจสอบแล้ว และส่งต่อ QA Manager",
    },
    "qa_mgr_approve": {
        "status": "completed",
        "fields": ["approve_comment", "sign_qa_mgr"],
        "allowed_roles": {"qa_mgr", "admin"},
        "notify_roles": ["qa", "qa_head", "manager", "chief"],
        "notify_message": "QA Manager อนุมัติคำขอ Clean Room แล้ว",
        "requester_message": "QA Manager อนุมัติคำขอของคุณเรียบร้อย",
        "qa_result": "Approved",
    },
    "qa_mgr_reject": {
        "status": "rejected",
        "fields": ["approve_comment", "sign_qa_mgr"],
        "allowed_roles": {"qa_mgr", "admin"},
        "notify_roles": ["manager", "chief"],
        "notify_message": "QA Manager ปฏิเสธคำขอ Clean Room",
        "requester_message": "QA Manager ปฏิเสธคำขอของคุณ โปรดตรวจสอบรายละเอียด",
        "qa_result": "Rejected",
    },
}


def _camel_or_snake(data: dict, key: str):
    if key in data:
        return data.get(key)
    parts = key.split("_")
    camel = parts[0] + "".join(p.title() for p in parts[1:])
    return data.get(camel)


@cleanroom_bp.route("/action/<int:id>", methods=["PATCH"])
@token_required
def process_cleanroom_action(current_user, id):
    """Unified action handler for Chief -> Manager -> QA -> QA Manager flow."""
    data = request.get_json() or {}
    action_key = (data.get("action") or "").strip().lower()
    definition = ACTION_DEFINITIONS.get(action_key)
    if not definition:
        return jsonify({"status": "error", "message": "Unsupported action"}), 400

    if current_user.role not in definition["allowed_roles"]:
        return jsonify({"status": "error", "message": "Permission denied for this action"}), 403

    record = ImportCleanRoom.query.get(id)
    if not record:
        return jsonify({"status": "error", "message": "Record not found"}), 404

    # fill fields from payload, fallback to user signature for sign_* fields
    for field in definition["fields"]:
        value = _camel_or_snake(data, field)
        if not value and field.startswith("sign_"):
            value = getattr(current_user, "signature_image", None)
        if value and field.startswith("sign_"):
            value = _normalize_signature(value)
        if value:
            setattr(record, field, value)

    # allow QA Manager to override qa_result if provided
    if "qa_result" in definition and not record.qa_result:
        record.qa_result = definition["qa_result"]
    if action_key.startswith("qa_mgr") and _camel_or_snake(data, "qa_result"):
        record.qa_result = _camel_or_snake(data, "qa_result")

    record.status = definition["status"]
    record.updated_at = datetime.utcnow()

    db.session.commit()

    record_audit_log(
        "cleanroom",
        action_key,
        actor_email=current_user.email,
        actor_role=current_user.role,
        actor_name=current_user.name,
        reference=record.doc_no,
        description=f"{action_key} on clean room request",
        metadata={"status": record.status},
    )

    _notify_roles(
        record,
        definition.get("notify_roles"),
        subject=f"[NHK] Clean Room update ({record.doc_no})",
        message=definition.get("notify_message", "มีการอัปเดตคำขอ Clean Room"),
    )
    _notify_requester(
        record,
        subject=f"[NHK] สถานะคำขอ Clean Room ({record.doc_no})",
        message=definition.get("requester_message", "มีการอัปเดตคำขอของคุณ"),
    )

    return jsonify({"status": "success", "message": f"Action {action_key} applied", "record": record.id}), 200


# ✅ 5. Get Next Document Number (กลับมาแล้ว!)
@cleanroom_bp.route("/next-docno", methods=["GET"])
def next_docno():
    try:
        last_record = ImportCleanRoom.query.order_by(ImportCleanRoom.id.desc()).first()
        next_id = (last_record.id + 1) if last_record else 1
        next_doc_no = f"DOC-{next_id:04d}"
        print(f"📄 Next DocNo generated: {next_doc_no}")
        return jsonify({"doc_no": next_doc_no}), 200

    except Exception as e:
        print("❌ Error while generating next docno:", str(e))
        print(traceback.format_exc())
        return jsonify({"status": "error", "message": str(e)}), 500


@cleanroom_bp.route("/health", methods=["GET"])
def cleanroom_health():
    try:
        total = ImportCleanRoom.query.count()
        completed = (
            ImportCleanRoom.query.filter(
                func.lower(ImportCleanRoom.status).in_(("qa reviewed", "completed", "approved", "closed"))
            ).count()
        )
        backlog = max(total - (completed or 0), 0)
        latest = (
            ImportCleanRoom.query.order_by(ImportCleanRoom.created_at.desc().nullslast())
            .with_entities(ImportCleanRoom.created_at)
            .first()
        )
        report_health_status("cleanroom", True, backlog=backlog)
        return jsonify(
            {
                "status": "ok",
                "documents": total,
                "backlog": backlog,
                "latestUpdate": latest.created_at.isoformat() if latest and latest.created_at else None,
            }
        ), 200
    except Exception as error:
        current_app.logger.error("Cleanroom health check failed: %s", error)
        report_health_status("cleanroom", False)
        return jsonify({"status": "error", "message": str(error)}), 500
