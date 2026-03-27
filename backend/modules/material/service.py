from __future__ import annotations

from collections import OrderedDict
from datetime import datetime, timedelta
from typing import List, Optional

from sqlalchemy import func

from extensions import db
from models import MaterialFlowDocument, Notification, User


class MaterialServiceError(RuntimeError):
    pass


class MaterialFlowService:
    TREND_WEEKS = 6
    URGENT_STATUSES = {
        "store_preparing",
        "store_issued",
        "tp_received",
        "awaiting_decision",
        "return_flow",
        "transfer_flow",
    }

    def __init__(self, session=None):
        self.session = session or db.session

    def generate_doc_no(self) -> str:
        # Customer format: REQ-YYMM-0001 (running resets by month)
        prefix = datetime.utcnow().strftime("REQ-%y%m")
        last_doc = (
            MaterialFlowDocument.query.filter(MaterialFlowDocument.doc_no.like(f"{prefix}-%"))
            .order_by(MaterialFlowDocument.doc_no.desc())
            .first()
        )
        if last_doc:
            try:
                last_seq = int(last_doc.doc_no.split("-")[-1])
            except ValueError:
                last_seq = 0
        else:
            last_seq = 0
        return f"{prefix}-{last_seq + 1:04d}"

    def find_document(self, payload: dict) -> Optional[MaterialFlowDocument]:
        document_id = payload.get("documentId") or payload.get("document_id")
        doc_no = payload.get("docNo") or payload.get("doc_no")

        doc = None
        if document_id:
            doc = MaterialFlowDocument.query.get(document_id)
        if doc is None and doc_no:
            doc = MaterialFlowDocument.query.filter_by(doc_no=doc_no).first()
        return doc

    def notify(
        self,
        document: MaterialFlowDocument,
        roles: List[str],
        message: str,
        extra_emails: Optional[List[str]] = None,
    ) -> None:
        if not document:
            raise MaterialServiceError("Document is required for notifications")
        if not roles and not extra_emails:
            return

        title = f"[Material Flow] {document.doc_no}"
        sent_emails: set[str] = set()

        def _record(email: str) -> None:
            normalized = (email or "").strip()
            if not normalized:
                return
            key = normalized.lower()
            if key in sent_emails:
                return
            sent_emails.add(key)
            notification = Notification(
                user_email=key,
                title=title,
                message=message,
            )
            db.session.add(notification)

        if roles:
            for user in User.query.filter(User.role.in_(roles)).all():
                _record(user.email)
        if extra_emails:
            for email in extra_emails:
                _record(email)

    def _status_bucket(self, status: Optional[str]) -> str:
        normalized = (status or "").strip().lower()
        if normalized in {"completed", "done", "returned", "depleted"}:
            return "completed"
        if "reject" in normalized or normalized == "cancelled":
            return "rejected"
        return "pending"

    def get_dashboard(self, limit: int = 12) -> dict:
        limit = max(1, min(limit, 50))
        status_counts = dict(
            self.session.query(
                MaterialFlowDocument.status,
                func.count(MaterialFlowDocument.id),
            )
            .group_by(MaterialFlowDocument.status)
            .all()
        )
        total = sum(status_counts.values())
        completed = sum(
            count for status, count in status_counts.items() if self._status_bucket(status) == "completed"
        )
        rejected = sum(
            count for status, count in status_counts.items() if self._status_bucket(status) == "rejected"
        )
        pending = max(total - completed - rejected, 0)
        urgent = sum(
            count for status, count in status_counts.items() if (status or "").strip() in self.URGENT_STATUSES
        )

        summary = {
            "total": int(total),
            "completed": int(completed),
            "pending": int(pending),
            "rejected": int(rejected),
            "urgent": int(urgent),
        }

        recent_docs = (
            MaterialFlowDocument.query.order_by(MaterialFlowDocument.created_at.desc())
            .limit(limit)
            .all()
        )
        requests_payload = []
        for doc in recent_docs:
            priority = "high" if (doc.status or "").strip() in self.URGENT_STATUSES else "medium"
            if (doc.status or "").strip().lower() == "completed":
                priority = "low"
            requests_payload.append(
                {
                    "id": doc.id,
                    "requestNo": doc.doc_no,
                    "material": doc.material,
                    "partName": doc.part_no,
                    "line": doc.line_no,
                    "section": doc.section,
                    "status": doc.status,
                    "priority": priority,
                    "requestedAt": doc.created_at.isoformat() if doc.created_at else None,
                    "fulfilledAt": doc.completed_at.isoformat() if doc.completed_at else None,
                }
            )

        now = datetime.utcnow()
        min_date = now - timedelta(weeks=self.TREND_WEEKS + 2)
        recent_for_trend = (
            MaterialFlowDocument.query.filter(MaterialFlowDocument.created_at >= min_date).all()
        )
        buckets: dict[str, dict[str, int]] = {}
        for doc in recent_for_trend:
            created = doc.created_at or now
            iso_year, iso_week, _ = created.isocalendar()
            key = f"{iso_year}-W{iso_week:02d}"
            bucket = buckets.setdefault(
                key,
                {
                    "week": key,
                    "completed": 0,
                    "pending": 0,
                    "rejected": 0,
                    "leadHours": 0.0,
                    "completedCount": 0,
                },
            )
            bucket[self._status_bucket(doc.status)] += 1
            if doc.completed_at and doc.created_at:
                lead_hours = max(
                    (doc.completed_at - doc.created_at).total_seconds() / 3600.0,
                    0,
                )
                bucket["leadHours"] += lead_hours
                bucket["completedCount"] += 1

        week_keys: List[str] = []
        cursor = now
        seen = set()
        for _ in range(self.TREND_WEEKS):
            iso_year, iso_week, _ = cursor.isocalendar()
            key = f"{iso_year}-W{iso_week:02d}"
            if key not in seen:
                week_keys.append(key)
                seen.add(key)
            cursor -= timedelta(weeks=1)
        week_keys = list(reversed(week_keys))
        trend = []
        for key in week_keys:
            bucket = buckets.get(
                key,
                {
                    "week": key,
                    "completed": 0,
                    "pending": 0,
                    "rejected": 0,
                    "leadHours": 0.0,
                    "completedCount": 0,
                },
            )
            avg_lead = None
            if bucket.get("completedCount"):
                avg_lead = round(bucket["leadHours"] / bucket["completedCount"], 1)
            trend.append(
                {
                    "week": bucket["week"],
                    "completed": int(bucket["completed"]),
                    "pending": int(bucket["pending"]),
                    "rejected": int(bucket["rejected"]),
                    "avg_lead_time": avg_lead,
                }
            )

        stale_threshold = now - timedelta(days=3)
        alert_candidates = (
            MaterialFlowDocument.query.filter(
                MaterialFlowDocument.status != "completed",
                MaterialFlowDocument.created_at <= stale_threshold,
            )
            .order_by(MaterialFlowDocument.created_at.asc())
            .limit(5)
            .all()
        )
        alerts = []
        for doc in alert_candidates:
            created = doc.created_at or now
            age_days = (now - created).days
            alerts.append(
                {
                    "id": doc.id,
                    "timestamp": created.isoformat(),
                    "severity": "warning" if age_days < 7 else "critical",
                    "message": f"{doc.doc_no} pending at {doc.status or 'unknown'} for {age_days} day(s)",
                }
            )

        return {
            "summary": summary,
            "requests": requests_payload,
            "trend": trend,
            "alerts": alerts,
        }
