from __future__ import annotations

import json
import time
from datetime import datetime
from typing import Any, Dict, Iterable, List, Optional, Set

from flask import current_app
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError, OperationalError

from extensions import db
from models import (
    InternalChangeDocCounter,
    InternalChangeAttachment,
    InternalChangeFollowUp,
    InternalChangeRelatedDocument,
    InternalChangeRequest,
    Notification,
)
from utils.image_utils import normalize_image_data_url


class InternalChangeServiceError(RuntimeError):
    pass


class InternalChangeService:
    DOC_NO_RETRY_LIMIT = 5
    DOC_NO_RETRY_DELAY = 0.02
    ATTACHMENT_FILE_TYPE_MAX_LENGTH = 50

    def __init__(self, session=None):
        self.session = session or db.session

    def _normalize_attachment_file_type(self, raw_value: Any) -> str:
        file_type = str(raw_value or "").strip().lower() or "application/octet-stream"
        return file_type[: self.ATTACHMENT_FILE_TYPE_MAX_LENGTH]

    def generate_doc_no(self) -> str:
        prefix = datetime.utcnow().strftime("ICR-%Y%m")
        next_seq = self._reserve_doc_sequence(prefix)
        return f"{prefix}-{next_seq:03d}"

    def _reserve_doc_sequence(self, prefix: str) -> int:
        for attempt in range(self.DOC_NO_RETRY_LIMIT):
            try:
                counter = self.session.execute(
                    select(InternalChangeDocCounter)
                    .where(InternalChangeDocCounter.prefix == prefix)
                    .with_for_update()
                ).scalar_one_or_none()

                if counter is None:
                    last_seq = self._get_last_sequence(prefix)
                    counter = InternalChangeDocCounter(prefix=prefix, last_seq=last_seq + 1)
                    self.session.add(counter)
                    self.session.flush()
                    return counter.last_seq

                counter.last_seq += 1
                self.session.flush()
                return counter.last_seq
            except (IntegrityError, OperationalError) as exc:
                self.session.rollback()
                if attempt + 1 >= self.DOC_NO_RETRY_LIMIT:
                    raise InternalChangeServiceError(
                        "Failed to allocate internal change document number."
                    ) from exc
                time.sleep(self.DOC_NO_RETRY_DELAY * (attempt + 1))
        raise InternalChangeServiceError("Failed to allocate internal change document number.")

    def _get_last_sequence(self, prefix: str) -> int:
        last_doc_no = self.session.execute(
            select(InternalChangeRequest.doc_no)
            .where(InternalChangeRequest.doc_no.like(f"{prefix}-%"))
            .order_by(InternalChangeRequest.doc_no.desc())
            .limit(1)
        ).scalar_one_or_none()
        return self._parse_sequence(last_doc_no)

    def _parse_sequence(self, doc_no: Optional[str]) -> int:
        if not doc_no:
            return 0
        try:
            return int(str(doc_no).split("-")[-1])
        except (ValueError, IndexError):
            return 0

    def dump_json(self, value: Any) -> Optional[str]:
        if value is None:
            return None
        if isinstance(value, str):
            return value
        try:
            return json.dumps(value)
        except TypeError:
            return str(value)

    def coerce_bool(self, value: Any) -> bool:
        if isinstance(value, bool):
            return value
        if value is None:
            return False
        if isinstance(value, (int, float)):
            return bool(value)
        if isinstance(value, str):
            normalized = value.strip().lower()
            return normalized in {"1", "true", "yes", "y", "need"}
        return bool(value)

    def coerce_datetime(self, value: Any) -> Optional[datetime]:
        if not value:
            return None
        if isinstance(value, datetime):
            return value
        if isinstance(value, (int, float)):
            try:
                return datetime.fromtimestamp(value)
            except (OSError, OverflowError, ValueError):
                return None
        if isinstance(value, str):
            candidate = value.strip()
            if not candidate:
                return None
            try:
                return datetime.fromisoformat(candidate)
            except ValueError:
                for fmt in ("%Y-%m-%d %H:%M:%S", "%Y-%m-%d"):
                    try:
                        return datetime.strptime(candidate, fmt)
                    except ValueError:
                        continue
        return None

    def load_route_plan(self, record: InternalChangeRequest) -> dict[str, Any]:
        if not record.route_plan:
            return {}
        try:
            data = json.loads(record.route_plan)
            if isinstance(data, dict):
                return data
        except (TypeError, json.JSONDecodeError):
            return {}
        return {}

    def queue_notification(self, email: Optional[str], title: str, message: str) -> None:
        if not email:
            return
        notification = Notification(
            user_email=email,
            title=title[:200],
            message=message[:1000],
        )
        db.session.add(notification)

    def upsert_related_documents(
        self, change_request: InternalChangeRequest, documents: List[dict[str, Any]]
    ) -> None:
        change_request.related_documents.clear()
        for item in documents:
            doc = InternalChangeRelatedDocument(
                document_name=item.get("documentName"),
                document_number=item.get("documentNumber"),
                responsible=item.get("responsible"),
                due_date=item.get("dueDate"),
            )
            change_request.related_documents.append(doc)

    def upsert_attachments(
        self, change_request: InternalChangeRequest, attachments: List[dict[str, Any]]
    ) -> None:
        change_request.attachments.clear()
        for item in attachments:
            attachment = InternalChangeAttachment(
                file_name=item.get("fileName"),
                file_path=normalize_image_data_url(
                    item.get("filePath"),
                    max_width=1600,
                    max_height=1600,
                ),
                file_type=self._normalize_attachment_file_type(item.get("fileType")),
            )
            change_request.attachments.append(attachment)

    def normalize_followup_status(self, followup: InternalChangeFollowUp) -> None:
        if getattr(followup, "stage", None) == "completed":
            followup.status = "completed"
            return
        if not followup.due_date:
            return
        try:
            due_dt = datetime.strptime(followup.due_date, "%Y-%m-%d")
        except ValueError:
            return
        if due_dt < datetime.utcnow().date() and followup.status not in {"overdue", "completed"}:
            followup.status = "overdue"

    def update_followup_status(self, record: InternalChangeRequest) -> None:
        if not record.followups:
            record.followup_status = None
            return

        for followup in record.followups:
            self.normalize_followup_status(followup)

        status_priority = {"overdue": 3, "pending": 2, "in_progress": 1, "completed": 0}
        highest = max(status_priority.get((followup.status or "pending"), 2) for followup in record.followups)
        reverse_map = {value: key for key, value in status_priority.items()}
        record.followup_status = reverse_map.get(highest, "pending")

    def ensure_default_followups(self, record: InternalChangeRequest) -> List[InternalChangeFollowUp]:
        if not record.monitor_required:
            return []
        if record.followups:
            return []

        created: List[InternalChangeFollowUp] = []
        monitoring = InternalChangeFollowUp(
            item_type="monitoring",
            description="Request monitoring data results after change",
            status="pending",
            stage="respond",
        )
        implementation = InternalChangeFollowUp(
            item_type="implementation_result",
            description="Result of implement of the changes",
            status="pending",
            stage="respond",
        )
        created.extend([monitoring, implementation])
        record.followups.extend(created)
        self.update_followup_status(record)
        return created

    def upsert_followups(
        self, change_request: InternalChangeRequest, followups: List[dict[str, Any]]
    ) -> None:
        change_request.followups.clear()
        for item in followups:
            followup = InternalChangeFollowUp(
                item_type=item.get("itemType") or "monitoring",
                description=item.get("description"),
                responsible=item.get("responsible"),
                due_date=item.get("dueDate"),
                status=item.get("status") or "pending",
                comment=item.get("comment"),
                result=item.get("result"),
                updated_by=item.get("updatedBy"),
            )
            self.normalize_followup_status(followup)
            change_request.followups.append(followup)
        self.update_followup_status(change_request)

    def get_dashboard(self, limit: int = 6) -> dict:
        safe_limit = max(1, min(limit, 25))
        status_counts = dict(
            self.session.query(
                InternalChangeRequest.status,
                func.count(InternalChangeRequest.id),
            )
            .group_by(InternalChangeRequest.status)
            .all()
        )
        step_counts = dict(
            self.session.query(
                InternalChangeRequest.current_step,
                func.count(InternalChangeRequest.id),
            )
            .group_by(InternalChangeRequest.current_step)
            .all()
        )
        total = sum(status_counts.values())

        recent = (
            InternalChangeRequest.query.order_by(
                InternalChangeRequest.updated_at.desc().nullslast(),
                InternalChangeRequest.created_at.desc().nullslast(),
            )
            .limit(safe_limit)
            .all()
        )
        recent_payload = [
            {
                "id": record.id,
                "docNo": record.doc_no,
                "requesterName": record.requester_name,
                "customerName": record.customer_name,
                "status": record.status,
                "followupStatus": record.followup_status,
                "monitorRequired": record.monitor_required,
                "updatedAt": record.updated_at.isoformat() if record.updated_at else None,
            }
            for record in recent
        ]

        return {
            "summary": {
                "total": int(total),
                "statusCounts": {k or "unknown": int(v) for k, v in status_counts.items()},
                "stepCounts": {k or "unknown": int(v) for k, v in step_counts.items()},
            },
            "recent": recent_payload,
        }
