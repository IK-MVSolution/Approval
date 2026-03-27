from __future__ import annotations

import uuid
from datetime import datetime, timedelta
from typing import List, Optional

from sqlalchemy import func
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import joinedload

from extensions import db
from models import AdhesiveUsage, AdhesiveFreezerStock


class AdhesiveServiceError(RuntimeError):
    def __init__(self, message: str, status_code: int = 500):
        super().__init__(message)
        self.status_code = status_code


class AdhesiveService:
    """Utility helpers for adhesive flow routes."""

    NEAR_EXPIRY_MINUTES = 90
    WITHDRAW_FOLLOW_UP_HOURS = 18

    def __init__(self, session=None):
        self.session = session or db.session

    def generate_record_id(self) -> str:
        now = datetime.utcnow()
        suffix = uuid.uuid4().hex[:6].upper()
        return f"ADH-{now.strftime('%Y%m%d')}-{now.strftime('%H%M%S')}-{suffix}"

    def generate_deposit_record_id(self) -> str:
        now = datetime.utcnow()
        suffix = uuid.uuid4().hex[:6].upper()
        return f"ADH-IN-{now.strftime('%Y%m%d')}-{now.strftime('%H%M%S')}-{suffix}"

    def parse_datetime(self, value, field_name: str | None = None):
        if value in (None, "", "null"):
            return None
        if isinstance(value, datetime):
            return value
        if isinstance(value, (int, float)):
            try:
                if value > 10**12:
                    return datetime.utcfromtimestamp(value / 1000.0)
                return datetime.utcfromtimestamp(value)
            except (OverflowError, OSError, ValueError) as error:
                raise AdhesiveServiceError(
                    f"Invalid datetime value for {field_name or 'datetime'}", status_code=400
                ) from error

        value = str(value).strip()
        if not value:
            return None

        accepted_formats = [
            "%Y-%m-%dT%H:%M",
            "%Y-%m-%dT%H:%M:%S",
            "%Y-%m-%d %H:%M",
            "%Y-%m-%d %H:%M:%S",
        ]
        for fmt in accepted_formats:
            try:
                return datetime.strptime(value, fmt)
            except ValueError:
                continue

        try:
            return datetime.fromisoformat(value)
        except ValueError as error:
            raise AdhesiveServiceError(
                f"Invalid datetime value for {field_name or 'datetime'}: {value}", status_code=400
            ) from error

    def parse_date(self, value, default_to_end: bool = False):
        if not value:
            return None
        value = str(value).strip()
        if not value:
            return None
        try:
            date_value = datetime.strptime(value, "%Y-%m-%d")
            if default_to_end:
                return date_value + timedelta(days=1)
            return date_value
        except ValueError:
            return self.parse_datetime(value)

    def find_usage(self, record_identifier: Optional[str], record_code: Optional[str]):
        usage = None
        if record_identifier:
            usage = AdhesiveUsage.query.get(record_identifier)
        if usage is None and record_code:
            usage = AdhesiveUsage.query.filter_by(record_id=record_code).first()
        return usage

    def list_records(
        self,
        start=None,
        end=None,
        line=None,
        adhesive_type=None,
        status=None,
        record_id=None,
        batch_no=None,
        withdraw_date=None,
        use_date=None,
        dispose_date=None,
        limit: Optional[int] = None,
    ) -> List[AdhesiveUsage]:
        query = AdhesiveUsage.query
        if start:
            start_dt = self.parse_date(start)
            if start_dt:
                query = query.filter(AdhesiveUsage.issue_datetime >= start_dt)
        if end:
            end_dt = self.parse_date(end, default_to_end=True)
            if end_dt:
                query = query.filter(AdhesiveUsage.issue_datetime < end_dt)
        if line:
            query = query.filter(func.lower(AdhesiveUsage.line_no) == line.lower())
        if adhesive_type:
            query = query.filter(
                func.lower(func.coalesce(AdhesiveUsage.adhesive_type, "")) == str(adhesive_type).lower()
            )
        if record_id:
            query = query.filter(AdhesiveUsage.record_id == str(record_id).strip())
        if batch_no:
            query = query.filter(
                func.lower(func.coalesce(AdhesiveUsage.batch_no, "")) == str(batch_no).strip().lower()
            )

        def _apply_exact_date_filter(date_value):
            if not date_value:
                return None
            start_dt = self.parse_date(date_value)
            end_dt = self.parse_date(date_value, default_to_end=True)
            return start_dt, end_dt

        withdraw_range = _apply_exact_date_filter(withdraw_date)
        if withdraw_range:
            start_dt, end_dt = withdraw_range
            if start_dt:
                query = query.filter(AdhesiveUsage.issue_datetime >= start_dt)
            if end_dt:
                query = query.filter(AdhesiveUsage.issue_datetime < end_dt)

        use_range = _apply_exact_date_filter(use_date)
        if use_range:
            start_dt, end_dt = use_range
            if start_dt:
                query = query.filter(AdhesiveUsage.use_datetime >= start_dt)
            if end_dt:
                query = query.filter(AdhesiveUsage.use_datetime < end_dt)

        dispose_range = _apply_exact_date_filter(dispose_date)
        if dispose_range:
            start_dt, end_dt = dispose_range
            if start_dt:
                query = query.filter(AdhesiveUsage.dispose_datetime >= start_dt)
            if end_dt:
                query = query.filter(AdhesiveUsage.dispose_datetime < end_dt)

        normalized_status = str(status or "").strip().lower()
        if normalized_status == "ready":
            query = query.filter(
                AdhesiveUsage.issue_datetime.isnot(None),
                AdhesiveUsage.use_datetime.is_(None),
                AdhesiveUsage.dispose_datetime.is_(None),
            )
        elif normalized_status == "using":
            query = query.filter(
                AdhesiveUsage.use_datetime.isnot(None),
                AdhesiveUsage.dispose_datetime.is_(None),
            )
        elif normalized_status == "dispose":
            query = query.filter(AdhesiveUsage.dispose_datetime.isnot(None))

        query = query.order_by(
            AdhesiveUsage.issue_datetime.desc().nullslast(), AdhesiveUsage.created_at.desc()
        )
        if limit:
            query = query.limit(max(1, min(int(limit), 500)))
        return query.all()

    def summary(self) -> dict:
        total_records = AdhesiveUsage.query.count()
        total_withdraw_qty = (
            self.session.query(func.coalesce(func.sum(AdhesiveUsage.withdraw_qty), 0)).scalar() or 0
        )
        latest_issue = self.session.query(func.max(AdhesiveUsage.issue_datetime)).scalar()
        return {
            "totalRecords": total_records,
            "totalWithdrawQty": int(total_withdraw_qty),
            "latestIssueDatetime": latest_issue.isoformat() if latest_issue else None,
        }

    def get_dashboard(self, start=None, end=None, line=None, limit: int = 50) -> dict:
        limit = max(1, min(limit, 200))
        query = AdhesiveUsage.query
        if start:
            start_dt = self.parse_date(start)
            if start_dt:
                query = query.filter(AdhesiveUsage.issue_datetime >= start_dt)
        if end:
            end_dt = self.parse_date(end, default_to_end=True)
            if end_dt:
                query = query.filter(AdhesiveUsage.issue_datetime < end_dt)
        if line:
            query = query.filter(func.lower(AdhesiveUsage.line_no) == line.lower())

        total_records = query.count()
        total_withdraw_qty = (
            query.with_entities(func.coalesce(func.sum(AdhesiveUsage.withdraw_qty), 0)).scalar() or 0
        )
        unique_lines = (
            query.with_entities(func.count(func.distinct(func.coalesce(AdhesiveUsage.line_no, "")))).scalar()
            or 0
        )

        records = (
            query.options(joinedload(AdhesiveUsage.nozzle_records))
            .order_by(
                AdhesiveUsage.issue_datetime.desc().nullslast(),
                AdhesiveUsage.created_at.desc(),
            )
            .limit(limit)
            .all()
        )

        now = datetime.utcnow()
        alerts = []
        records_payload = []
        for usage in records:
            payload = usage.to_dict()
            payload["nozzles"] = [
                {
                    "slot": nozzle.slot,
                    "lot": nozzle.lot,
                    "nozzle": nozzle.nozzle,
                }
                for nozzle in usage.nozzle_records
            ]
            payload["recordId"] = usage.record_id
            records_payload.append(payload)

            expire_at = usage.expire_datetime
            issue_at = usage.issue_datetime
            use_at = usage.use_datetime
            if issue_at and not use_at:
                elapsed_hours = (now - issue_at).total_seconds() / 3600.0
                if elapsed_hours >= self.WITHDRAW_FOLLOW_UP_HOURS:
                    alerts.append(
                        {
                            "type": "withdraw_follow_up",
                            "recordId": usage.record_id,
                            "lineNo": usage.line_no,
                            "adhesiveType": usage.adhesive_type,
                            "elapsedHours": round(elapsed_hours, 1),
                            "thresholdHours": self.WITHDRAW_FOLLOW_UP_HOURS,
                        }
                    )
            if expire_at and not use_at:
                diff_minutes = (expire_at - now).total_seconds() / 60.0
                if 0 <= diff_minutes <= self.NEAR_EXPIRY_MINUTES:
                    alerts.append(
                        {
                            "type": "near_expiry",
                            "recordId": usage.record_id,
                            "lineNo": usage.line_no,
                            "adhesiveType": usage.adhesive_type,
                            "expiresInMinutes": round(diff_minutes),
                        }
                    )

        return {
            "summary": {
                "totalRecords": int(total_records),
                "totalWithdrawQty": int(total_withdraw_qty),
                "uniqueLines": int(unique_lines),
            },
            "records": records_payload,
            "alerts": alerts,
        }

    def list_expiring_soon(self, hours: int = 24, limit: int = 50) -> List[AdhesiveUsage]:
        """List usage records that expire within the next `hours` hours and are not yet disposed."""
        now = datetime.utcnow()
        cutoff = now + timedelta(hours=max(1, min(hours, 168)))  # 1–168h
        query = (
            AdhesiveUsage.query.filter(
                AdhesiveUsage.expire_datetime.isnot(None),
                AdhesiveUsage.expire_datetime >= now,
                AdhesiveUsage.expire_datetime <= cutoff,
                AdhesiveUsage.dispose_datetime.is_(None),
            )
            .order_by(AdhesiveUsage.expire_datetime.asc())
            .limit(max(1, min(limit, 100)))
        )
        return query.all()

    def list_stock(self, freezer_no=None, include_zero: bool = False, limit: int = 200):
        query = AdhesiveFreezerStock.query
        if freezer_no is not None:
            query = query.filter(AdhesiveFreezerStock.freezer_no == freezer_no)
        if not include_zero:
            query = query.filter(AdhesiveFreezerStock.qty_available > 0)
        return query.order_by(
            AdhesiveFreezerStock.freezer_no.asc(),
            AdhesiveFreezerStock.expire_datetime.asc().nullslast(),
            AdhesiveFreezerStock.batch_no.asc(),
        ).limit(max(1, min(limit, 500))).all()
