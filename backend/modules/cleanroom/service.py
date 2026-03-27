from __future__ import annotations

from dataclasses import dataclass
from typing import List

from sqlalchemy import case, func, or_
from sqlalchemy.exc import SQLAlchemyError

from extensions import db
from models import ImportCleanRoom


class CleanroomServiceError(RuntimeError):
    """Raised when cleanroom service layer operations fail."""


def _serialize_record(record: ImportCleanRoom) -> dict:
    return {
        "id": record.id,
        "docNo": record.doc_no,
        "issueDate": record.issue_date,
        "importDate": record.import_date,
        "partName": record.part_name,
        "partDetail": record.part_detail,
        "reason": record.reason,
        "location": record.location,
        "remark": record.remark,
        "qaResult": record.qa_result,
        "qaComment": record.qa_comment,
        "chiefComment": record.chief_comment,
        "mgrComment": record.mgr_comment,
        "approveComment": record.approve_comment,
        "requesterName": record.requester_name,
        "requesterEmail": record.requester_email,
        "status": record.status,
        "createdAt": record.created_at.isoformat() if record.created_at else None,
    }


@dataclass
class CleanroomDashboardData:
    total: int
    approved: int
    rejected: int
    pending: int
    records: List[dict]


class CleanroomRecordService:
    """Encapsulates listing logic for cleanroom documents."""

    def __init__(self, session=None):
        self.session = session or db.session

    def list_all(self) -> List[dict]:
        try:
            records = (
                self.session.query(ImportCleanRoom)
                .order_by(ImportCleanRoom.id.desc())
                .all()
            )
            return [_serialize_record(record) for record in records]
        except SQLAlchemyError as error:
            raise CleanroomServiceError(str(error)) from error

    def list_pending(self) -> List[dict]:
        try:
            final_statuses = {"completed", "approved", "qa reviewed", "qa_mgr_approved", "closed", "rejected"}
            records = (
                self.session.query(ImportCleanRoom)
                .filter(~func.lower(func.coalesce(ImportCleanRoom.status, "")).in_(final_statuses))
                .order_by(ImportCleanRoom.id.desc())
                .all()
            )
            return [_serialize_record(record) for record in records]
        except SQLAlchemyError as error:
            raise CleanroomServiceError(str(error)) from error


class CleanroomDashboardService:
    """Provides aggregated dashboard information for cleanroom flow."""

    def __init__(self, session=None):
        self.session = session or db.session

    def get_dashboard(self, limit: int = 6) -> CleanroomDashboardData:
        safe_limit = max(1, min(limit, 25))
        try:
            status_norm = func.lower(func.coalesce(ImportCleanRoom.status, ""))
            qa_norm = func.lower(func.coalesce(ImportCleanRoom.qa_result, ""))

            approved_condition = or_(
                qa_norm.in_(("pass", "approved", "ok")),
                status_norm.in_(("approved", "qa reviewed", "completed", "filed")),
            )
            rejected_condition = or_(
                qa_norm.in_(("fail", "failed", "reject", "rejected", "ng")),
                status_norm.like("%reject%"),
            )

            total, approved, rejected = (
                self.session.query(
                    func.count(ImportCleanRoom.id),
                    func.coalesce(func.sum(case((approved_condition, 1), else_=0)), 0),
                    func.coalesce(func.sum(case((rejected_condition, 1), else_=0)), 0),
                ).one()
            )

            pending = max(total - (approved or 0) - (rejected or 0), 0)

            recent_records = (
                self.session.query(ImportCleanRoom)
                .order_by(
                    ImportCleanRoom.created_at.desc(), ImportCleanRoom.id.desc()
                )
                .limit(safe_limit)
                .all()
            )

            return CleanroomDashboardData(
                total=int(total or 0),
                approved=int(approved or 0),
                rejected=int(rejected or 0),
                pending=int(pending or 0),
                records=[
                    {
                        "id": record.id,
                        "docNo": record.doc_no,
                        "partName": record.part_name,
                        "location": record.location,
                        "qaResult": record.qa_result,
                        "status": record.status,
                        "createdAt": record.created_at.isoformat()
                        if record.created_at
                        else None,
                    }
                    for record in recent_records
                ],
            )
        except SQLAlchemyError as error:
            raise CleanroomServiceError(str(error)) from error
