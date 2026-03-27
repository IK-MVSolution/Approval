from __future__ import annotations

from datetime import datetime
import json
from typing import Any, Callable, Dict, List, Set

from flask import jsonify


def handle_update_stage(
    *,
    document: Any,
    payload: dict,
    actor_role: str,
    requester_stage_flow: Dict[str, Dict[str, str]],
    ack_step_flow: Dict[str, Dict[str, str]],
    admin_roles: Set[str],
    create_action: Callable[..., Any],
    approve_date_error_future: Callable[[str], str | None],
    notify_management_rejection_email: Callable[..., Any],
    notify_manager_stage_update_email: Callable[..., Any],
    record_audit_log: Callable[..., Any],
    serialize_document: Callable[..., dict],
):
    stage = str(payload.get("stage") or "").strip().lower()
    stage_config = requester_stage_flow.get(stage)
    if not stage_config:
        return jsonify({"message": "Unsupported stage"}), 400

    raw_decision = str(payload.get("decision") or payload.get("submission") or "approve").strip().lower()
    if raw_decision not in {"approve", "skip", "reject"}:
        raw_decision = "approve"
    decision = raw_decision
    if stage == "done" and decision == "skip":
        return jsonify({"message": "Full approve stage does not support skip"}), 400

    approve_date = str(payload.get("approveDate") or "").strip()
    comment = str(payload.get("comment") or "").strip()
    attachment_payload = payload.get("attachment")
    attachment = None
    if isinstance(attachment_payload, dict):
        file_path = str(attachment_payload.get("filePath") or "").strip()
        if file_path:
            attachment = {
                "fileName": str(attachment_payload.get("fileName") or "").strip(),
                "filePath": file_path,
                "fileType": str(attachment_payload.get("fileType") or "").strip(),
            }

    if decision == "approve":
        if not approve_date:
            return jsonify({"message": "approveDate is required for approve"}), 400
        future_err = approve_date_error_future(approve_date)
        if future_err:
            return jsonify({"message": future_err}), 400
    if decision == "reject" and not comment:
        return jsonify({"message": "comment is required for rejection"}), 400

    expected_step = str(stage_config.get("expected_step") or "").strip().lower()
    ack_step = str(stage_config.get("ack_step") or "").strip().lower()
    current_step = str(document.current_step or "").strip().lower()
    ordered_stages = list(requester_stage_flow.keys())
    expected_steps_by_stage = {
        stage_name: str((cfg or {}).get("expected_step") or "").strip().lower()
        for stage_name, cfg in requester_stage_flow.items()
    }
    ordered_expected_steps = [expected_steps_by_stage.get(stage_name, "") for stage_name in ordered_stages]
    current_stage_index = ordered_expected_steps.index(current_step) if current_step in ordered_expected_steps else -1
    target_stage_index = ordered_stages.index(stage) if stage in ordered_stages else -1
    if current_step != expected_step:
        # Allow requester/admin/IFC to revisit previously skipped stages while still in later requester step.
        # This is a metadata/action correction and does not move current_step backward.
        if (
            decision in {"approve", "reject"}
            and target_stage_index >= 0
            and current_stage_index >= 0
            and target_stage_index < current_stage_index
        ):
            note_payload = {
                "approveDate": approve_date,
                "comment": comment,
                "attachment": attachment,
                "decision": decision,
            }
            create_action(
                document,
                stage_config.get("action") or f"requester_update_{stage}",
                actor={"role": actor_role, "name": payload.get("actorName")},
                note=json.dumps(note_payload, ensure_ascii=False),
            )
            document.updated_at = datetime.utcnow()
            if decision == "approve":
                notify_manager_stage_update_email(
                    document,
                    stage=stage,
                    approve_date=approve_date,
                    comment=comment,
                    actor_name=payload.get("actorName"),
                    attachment=attachment,
                )
            record_audit_log(
                "prototype",
                "update_stage",
                actor_email=(payload.get("actorEmail") or "").lower() or None,
                actor_role=payload.get("actorRole"),
                actor_name=payload.get("actorName"),
                reference=document.doc_no,
                description=f"Requester amended previous stage {stage} while at {document.current_step}",
                metadata={
                    "stage": stage,
                    "currentStep": document.current_step,
                    "decision": decision,
                    "amendSkippedStage": True,
                },
            )
            return jsonify({"message": "Stage updated", "document": serialize_document(document)}), 200

        if actor_role in admin_roles and ack_step and current_step == ack_step and decision == "approve":
            note_payload = {
                "approveDate": approve_date,
                "comment": comment,
                "attachment": attachment,
                "decision": "approve",
            }
            create_action(
                document,
                stage_config.get("action") or f"requester_update_{stage}",
                actor={"role": actor_role, "name": payload.get("actorName")},
                note=json.dumps(note_payload, ensure_ascii=False),
            )
            document.updated_at = datetime.utcnow()
            record_audit_log(
                "prototype",
                "update_stage",
                actor_email=(payload.get("actorEmail") or "").lower() or None,
                actor_role=payload.get("actorRole"),
                actor_name=payload.get("actorName"),
                reference=document.doc_no,
                description=f"Amended {stage} stage metadata during acknowledge",
                metadata={"stage": stage, "currentStep": document.current_step, "amendDuringAck": True},
            )
            return jsonify({"message": "Stage metadata updated", "document": serialize_document(document)}), 200
        return jsonify({"message": f"Document is not in step {expected_step}"}), 400

    note_payload = {
        "approveDate": approve_date,
        "comment": comment,
        "attachment": attachment,
        "decision": decision,
    }

    if decision == "reject":
        document.status = "rejected"
        document.current_step = "rejected"
        document.updated_at = datetime.utcnow()
        create_action(
            document,
            stage_config.get("action") or f"requester_update_{stage}",
            actor={"role": actor_role, "name": payload.get("actorName")},
            note=json.dumps(note_payload, ensure_ascii=False),
        )
        notify_management_rejection_email(
            document,
            stage=stage,
            approve_date=approve_date,
            comment=comment,
            actor_name=payload.get("actorName"),
        )
        record_audit_log(
            "prototype",
            "update_stage",
            actor_email=(payload.get("actorEmail") or "").lower() or None,
            actor_role=payload.get("actorRole"),
            actor_name=payload.get("actorName"),
            reference=document.doc_no,
            description=f"Requester rejected stage {stage}",
            metadata={"stage": stage, "currentStep": document.current_step, "decision": decision},
        )
        return jsonify({"message": "Stage rejected", "document": serialize_document(document)}), 200

    if decision == "skip":
        skip_next = str(stage_config.get("skip_next_step") or "").strip().lower()
        if not skip_next:
            return jsonify({"message": "This stage does not support skip"}), 400
        document.current_step = skip_next
        document.updated_at = datetime.utcnow()
        create_action(
            document,
            stage_config.get("action") or f"requester_update_{stage}",
            actor={"role": actor_role, "name": payload.get("actorName")},
            note=json.dumps(note_payload, ensure_ascii=False),
        )
        record_audit_log(
            "prototype",
            "update_stage",
            actor_email=(payload.get("actorEmail") or "").lower() or None,
            actor_role=payload.get("actorRole"),
            actor_name=payload.get("actorName"),
            reference=document.doc_no,
            description=f"Requester skipped notify/ack for stage {stage}",
            metadata={"stage": stage, "currentStep": document.current_step, "decision": decision},
        )
        return jsonify({"message": "Stage skipped", "document": serialize_document(document)}), 200

    document.status = str(stage_config.get("status") or document.status)
    ack_step_key = str(stage_config.get("ack_step") or "").strip().lower()
    ack_config = ack_step_flow.get(ack_step_key)
    next_step = str(ack_config.get("next_step") or ack_step_key) if ack_config else ack_step_key
    if next_step == "completed":
        document.status = "done"
    document.current_step = next_step or document.current_step
    document.updated_at = datetime.utcnow()

    create_action(
        document,
        stage_config.get("action") or f"requester_update_{stage}",
        actor={"role": actor_role, "name": payload.get("actorName")},
        note=json.dumps(note_payload, ensure_ascii=False),
    )

    notify_manager_stage_update_email(
        document,
        stage=stage,
        approve_date=approve_date,
        comment=comment,
        actor_name=payload.get("actorName"),
        attachment=attachment,
    )

    record_audit_log(
        "prototype",
        "update_stage",
        actor_email=(payload.get("actorEmail") or "").lower() or None,
        actor_role=payload.get("actorRole"),
        actor_name=payload.get("actorName"),
        reference=document.doc_no,
        description=f"Requester updated stage to {stage}",
        metadata={"stage": stage, "currentStep": document.current_step, "decision": decision},
    )
    return jsonify({"message": "Stage updated", "document": serialize_document(document)}), 200


def handle_acknowledge_stage(
    *,
    document: Any,
    payload: dict,
    actor_role: str,
    requester_stage_flow: Dict[str, Dict[str, str]],
    ack_step_flow: Dict[str, Dict[str, str]],
    manager_role_to_section: Dict[str, str],
    admin_roles: Set[str],
    required_ack_sections: Callable[[], List[str]],
    extract_ack_sections: Callable[[Any, str], Set[str]],
    create_action: Callable[..., Any],
    record_audit_log: Callable[..., Any],
    serialize_document: Callable[..., dict],
):
    stage = str(payload.get("stage") or "").strip().lower()
    if not stage:
        step = str(document.current_step or "").strip().lower()
        ack_config = ack_step_flow.get(step)
        stage = str(ack_config.get("stage") or "").strip().lower() if ack_config else ""
    if stage not in requester_stage_flow:
        return jsonify({"message": "Unknown stage for acknowledge"}), 400

    section_code = ""
    if actor_role in admin_roles:
        section_code = str(payload.get("sectionCode") or "").strip().upper()
    if not section_code:
        section_code = manager_role_to_section.get(actor_role, "")
    if not section_code:
        return jsonify({"message": "Permission denied for this notification action"}), 403

    required_sections = required_ack_sections()
    if section_code not in required_sections and actor_role not in admin_roles:
        return jsonify({"message": f"Section {section_code} is not required for this stage"}), 403

    acknowledged_sections = extract_ack_sections(document, stage)
    if section_code in acknowledged_sections:
        return jsonify({"message": "Receipt already recorded for this section", "document": serialize_document(document)}), 200

    create_action(
        document,
        "section_acknowledge",
        actor={"role": actor_role, "name": payload.get("actorName")},
        note=f"{stage}:{section_code}",
    )

    acknowledged_sections.add(section_code)
    document.updated_at = datetime.utcnow()

    record_audit_log(
        "prototype",
        "acknowledge_stage",
        actor_email=(payload.get("actorEmail") or "").lower() or None,
        actor_role=payload.get("actorRole"),
        actor_name=payload.get("actorName"),
        reference=document.doc_no,
        description=f"Section {section_code} confirmed receipt for {stage} (FYI)",
        metadata={
            "stage": stage,
            "sectionCode": section_code,
            "acknowledgedSections": sorted(acknowledged_sections),
        },
    )
    return jsonify({"message": "Receipt confirmed (FYI)", "document": serialize_document(document)}), 200

