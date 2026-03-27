from __future__ import annotations

from datetime import datetime
from typing import Any, Callable, Optional

from flask import jsonify

from extensions import db
from models import ImportPartAction


CreateNotificationsFn = Callable[..., Any]
RefreshRelatedAckFn = Callable[..., Any]
MarkSignTimestampFn = Callable[..., Any]
RecordAuditLogFn = Callable[..., Any]


def handle_manager_forward(
    *,
    doc: Any,
    payload: dict,
    action_key: str,
    actor_role: str,
    actor_name: str,
    actor_email: str,
    note: Any,
    now: datetime,
    definition: dict,
    create_notifications: CreateNotificationsFn,
    refresh_related_ack_entries: RefreshRelatedAckFn,
    mark_sign_timestamp: MarkSignTimestampFn,
    record_audit_log: RecordAuditLogFn,
):
    for field in definition.get("fields", []):
        value = payload.get(field)
        if value is not None:
            setattr(doc, field, value)

    mark_sign_timestamp(doc, action_key)

    # Related ACK is informational only; approval flow continues to QA immediately.
    doc.status = "qa_head_review"
    doc.current_step = "qa_staff_review"
    doc.updated_at = now

    entries = refresh_related_ack_entries(doc)
    related_notify_emails = [entry.recipient_email for entry in entries if entry.recipient_email]

    create_notifications(
        doc,
        ["qa", "qa_staff"],
        f"{actor_name or actor_role} ดำเนินการ {action_key} สำหรับ {doc.doc_no}",
        extra_emails=related_notify_emails + ([doc.requester_email] if definition.get("notify_requester") else []),
    )

    db.session.add(
        ImportPartAction(
            document_id=doc.id,
            action=action_key,
            actor_role=actor_role,
            actor_name=actor_name,
            note=note,
        )
    )

    record_audit_log(
        module="import_part",
        action=action_key,
        actor_email=actor_email or actor_name or actor_role or None,
        actor_role=actor_role,
        actor_name=actor_name,
        reference=doc.doc_no,
        description=f"{actor_name or actor_role or 'Unknown'} performed {action_key} on {doc.doc_no}",
        metadata={
            "note": note,
            "relatedAckPending": len([entry for entry in entries if (entry.status or '').lower() != 'acknowledged']),
        },
    )

    db.session.commit()
    return jsonify({"message": "Updated", "document": doc.to_dict()}), 200


def handle_related_acknowledge(
    *,
    doc: Any,
    payload: dict,
    action_key: str,
    actor_role: str,
    actor_name: str,
    actor_email: str,
    note: Any,
    now: datetime,
    record_audit_log: RecordAuditLogFn,
):
    matched = []
    for entry in doc.related_ack_entries or []:
        if (entry.status or "").lower() == "acknowledged":
            continue
        if actor_email and (entry.recipient_email or "").lower() != actor_email:
            continue
        matched.append(entry)

    if not matched and (doc.related_ack_entries or []):
        return jsonify({"message": "No pending related acknowledge entry for this user"}), 400

    for entry in matched:
        entry.status = "acknowledged"
        entry.acknowledged_by_name = actor_name
        entry.acknowledged_by_email = actor_email or payload.get("actorEmail")
        entry.acknowledged_at = now
        entry.acknowledged_via = payload.get("ackVia") or "web"

    pending_entries = [entry for entry in (doc.related_ack_entries or []) if (entry.status or "").lower() != "acknowledged"]
    doc.related_ack_by = actor_name
    doc.related_ack_email = actor_email or payload.get("actorEmail")
    doc.related_ack_at = now
    # Related ACK does not alter approval status/current step.
    doc.updated_at = now

    db.session.add(
        ImportPartAction(
            document_id=doc.id,
            action=action_key,
            actor_role=actor_role,
            actor_name=actor_name,
            note=note,
        )
    )

    record_audit_log(
        module="import_part",
        action=action_key,
        actor_email=actor_email or actor_name or actor_role or None,
        actor_role=actor_role,
        actor_name=actor_name,
        reference=doc.doc_no,
        description=f"{actor_name or actor_role or 'Unknown'} acknowledged related section on {doc.doc_no}",
        metadata={"pendingRelatedAck": len(pending_entries)},
    )

    db.session.commit()
    return jsonify({"message": "Updated", "document": doc.to_dict()}), 200


def handle_qa_staff_or_head_review(
    *,
    doc: Any,
    payload: dict,
    action_key: str,
    actor_role: str,
    actor_name: str,
    actor_email: str,
    note: Any,
    now: datetime,
    qa_head_result: Any,
    qa_head_remark: Any,
    qa_reviewer_name: Any,
    qa_reviewer_email: Any,
    qa_chief_name: Any,
    qa_chief_email: Any,
    qa_mgr_name: Any,
    qa_mgr_email: Any,
    definition: Optional[dict],
    create_notifications: CreateNotificationsFn,
    mark_sign_timestamp: MarkSignTimestampFn,
    record_audit_log: RecordAuditLogFn,
):
    if qa_head_result is not None:
        doc.qa_head_result = qa_head_result
    if qa_head_remark is not None:
        doc.qa_head_remark = qa_head_remark
    if qa_reviewer_name is not None:
        doc.qa_reviewer_name = qa_reviewer_name
    if qa_reviewer_email is not None:
        doc.qa_reviewer_email = qa_reviewer_email
    if qa_chief_name is not None:
        doc.qa_chief_name = qa_chief_name
    if qa_chief_email is not None:
        doc.qa_chief_email = qa_chief_email
    if qa_mgr_name is not None:
        doc.qa_mgr_name = qa_mgr_name
    if qa_mgr_email is not None:
        doc.qa_mgr_email = qa_mgr_email

    if payload.get("sign_qa_head") is not None:
        doc.sign_qa_head = payload.get("sign_qa_head")

    mark_sign_timestamp(doc, action_key)

    doc.status = "qa_reviewed"
    doc.current_step = "qa_chief_review"
    doc.updated_at = now

    db.session.add(
        ImportPartAction(
            document_id=doc.id,
            action=action_key,
            actor_role=actor_role,
            actor_name=actor_name,
            note=note,
        )
    )

    create_notifications(
        doc,
        [],
        f"{actor_name or actor_role} ดำเนินการ {action_key} สำหรับ {doc.doc_no}",
        extra_emails=[doc.qa_chief_email, doc.requester_email],
    )

    record_audit_log(
        module="import_part",
        action=action_key,
        actor_email=actor_email or actor_name or actor_role or None,
        actor_role=actor_role,
        actor_name=actor_name,
        reference=doc.doc_no,
        description=f"{actor_name or actor_role or 'Unknown'} performed {action_key} on {doc.doc_no}",
        metadata={
            "qa_head_result": qa_head_result,
            "qa_head_remark": qa_head_remark,
            "qa_chief_email": qa_chief_email,
            "qa_mgr_email": qa_mgr_email,
        },
    )

    db.session.commit()
    return jsonify({"message": "Updated", "document": doc.to_dict()}), 200


def handle_qa_chief_approve(
    *,
    doc: Any,
    action_key: str,
    actor_role: str,
    actor_name: str,
    actor_email: str,
    note: Any,
    now: datetime,
    create_notifications: CreateNotificationsFn,
    mark_sign_timestamp: MarkSignTimestampFn,
    record_audit_log: RecordAuditLogFn,
):
    mark_sign_timestamp(doc, action_key)
    doc.status = "qa_mgr_review"
    doc.current_step = "qa_mgr_review"
    doc.updated_at = now

    db.session.add(
        ImportPartAction(
            document_id=doc.id,
            action=action_key,
            actor_role=actor_role,
            actor_name=actor_name,
            note=note,
        )
    )

    create_notifications(
        doc,
        [],
        f"{actor_name or actor_role} ดำเนินการ {action_key} สำหรับ {doc.doc_no}",
        extra_emails=[doc.qa_mgr_email, doc.requester_email],
    )

    record_audit_log(
        module="import_part",
        action=action_key,
        actor_email=actor_email or actor_name or actor_role or None,
        actor_role=actor_role,
        actor_name=actor_name,
        reference=doc.doc_no,
        description=f"{actor_name or actor_role or 'Unknown'} performed {action_key} on {doc.doc_no}",
        metadata={"note": note},
    )

    db.session.commit()
    return jsonify({"message": "Updated", "document": doc.to_dict()}), 200

