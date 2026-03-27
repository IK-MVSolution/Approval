from __future__ import annotations

from datetime import datetime, timedelta
from typing import Any, Dict, List, Optional

from sqlalchemy import func
from sqlalchemy.orm import selectinload

from extensions import db
from models import Nozzle, NozzleEvent


class NozzleServiceError(RuntimeError):
    pass


class NozzleService:
    TREND_WEEKS = 6
    WASHING_ALERT_HOURS = 24

    def __init__(self, session=None):
        self.session = session or db.session

    def parse_datetime(self, value):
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
            text = value.strip()
            if not text:
                return None

            if text.endswith("Z"):
                text = text[:-1] + "+00:00"

            try:
                return datetime.fromisoformat(text)
            except ValueError:
                pass

            for fmt in (
                "%Y-%m-%dT%H:%M",
                "%Y-%m-%dT%H:%M:%S",
                "%Y-%m-%d %H:%M:%S",
                "%Y-%m-%d",
                "%d/%m/%Y %H:%M:%S",
                "%d/%m/%Y",
            ):
                try:
                    return datetime.strptime(text, fmt)
                except ValueError:
                    continue
        return None

    def serialize_nozzle(self, nozzle: Nozzle) -> Dict[str, Any]:
        payload = nozzle.to_dict()
        # Events are already eagerly loaded and sorted desc by created_at
        all_events = list(nozzle.events) if nozzle.events else []

        payload["latestEvent"] = all_events[0].to_dict() if all_events else None

        using_ev = next((e for e in all_events if e.action == "start_using"), None)
        cleaning_ev = next((e for e in all_events if e.action in ("return_for_wash", "to_cleaning")), None)
        dispose_ev = next((e for e in all_events if e.action in ("dispose", "wash_ng")), None)

        payload["usingDate"] = using_ev.created_at.isoformat() if using_ev else None
        payload["cleaningDate"] = cleaning_ev.created_at.isoformat() if cleaning_ev else None
        payload["disposeDate"] = dispose_ev.created_at.isoformat() if dispose_ev else None
        payload["disposeReason"] = dispose_ev.note if dispose_ev else None
        return payload

    def summarize(self) -> Dict[str, int]:
        rows = (
            self.session.query(Nozzle.status, db.func.count(Nozzle.id))
            .group_by(Nozzle.status)
            .all()
        )
        base = {"Stock": 0, "Ready": 0, "Using": 0, "Washing": 0, "Cleaning": 0, "NG": 0, "Dispose": 0, "Out": 0}
        for status, count in rows:
            base[status] = count
        return base

    def get_dashboard(self, limit: int = 50) -> dict:
        limit = max(1, min(limit, 200))
        summary_counts = self.summarize()
        total = sum(summary_counts.values())
        near_maintenance = (
            self.session.query(Nozzle)
            .filter(Nozzle.status == "Washing")
            .count()
        )
        summary = {
            "total": int(total),
            "scheduled": summary_counts.get("Stock", 0),
            "in_use": summary_counts.get("Using", 0),
            "maintenance": int(near_maintenance),
        }

        assets = (
            Nozzle.query.options(selectinload(Nozzle.events))
            .order_by(Nozzle.updated_at.desc().nullslast(), Nozzle.id.desc())
            .limit(limit)
            .all()
        )
        assets_payload: List[dict] = []
        for nozzle in assets:
            all_events = list(nozzle.events) if nozzle.events else []
            latest_event = all_events[0] if all_events else None
            last_used_event = next((e for e in all_events if e.action == "issue"), None)
            last_cleaned_event = next(
                (e for e in all_events if e.action in ("wash_ok", "wash_okay", "wash_complete")), None
            )
            cycles = len(all_events)
            assets_payload.append(
                {
                    "id": nozzle.id,
                    "nozzleId": nozzle.tag_no,
                    "type": nozzle.nozzle_type,
                    "size": nozzle.model,
                    "line": nozzle.line,
                    "location": nozzle.section,
                    "status": nozzle.status,
                    "cycles": cycles,
                    "lastUsed": last_used_event.created_at.isoformat() if last_used_event else None,
                    "lastCleaned": last_cleaned_event.created_at.isoformat()
                    if last_cleaned_event
                    else None,
                    "technician": latest_event.performed_by if latest_event else None,
                }
            )

        now = datetime.utcnow()
        min_date = now - timedelta(weeks=self.TREND_WEEKS + 2)
        events = (
            NozzleEvent.query.filter(NozzleEvent.created_at >= min_date).all()
        )
        buckets: dict[str, dict[str, float]] = {}
        for event in events:
            created = event.created_at or now
            iso_year, iso_week, _ = created.isocalendar()
            key = f"{iso_year}-W{iso_week:02d}"
            bucket = buckets.setdefault(
                key,
                {
                    "week": key,
                    "cyclesCount": 0,
                    "lifetimeCount": 0,
                },
            )
            if event.action in {"issue", "return_for_wash"}:
                bucket["cyclesCount"] += 1
            if event.action in {"wash_ok", "wash_complete"}:
                bucket["lifetimeCount"] += 1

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
            bucket = buckets.get(key, {"week": key, "cyclesCount": 0, "lifetimeCount": 0})
            trend.append(
                {
                    "week": bucket["week"],
                    "avg_cycles": bucket["cyclesCount"],
                    "avg_lifetime": bucket["lifetimeCount"],
                }
            )

        washing_threshold = now - timedelta(hours=self.WASHING_ALERT_HOURS)
        alerts_query = (
            Nozzle.query.filter(Nozzle.status == "Washing", Nozzle.updated_at <= washing_threshold)
            .order_by(Nozzle.updated_at.asc().nullslast())
            .limit(5)
            .all()
        )
        alerts = []
        for nozzle in alerts_query:
            alerts.append(
                {
                    "id": nozzle.id,
                    "timestamp": nozzle.updated_at.isoformat() if nozzle.updated_at else None,
                    "severity": "warning",
                    "message": f"Nozzle {nozzle.tag_no} in washing for over {self.WASHING_ALERT_HOURS}h",
                }
            )

        return {
            "summary": summary,
            "assets": assets_payload,
            "trend": trend,
            "alerts": alerts,
        }
