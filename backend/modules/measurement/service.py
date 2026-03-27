from __future__ import annotations

import json
import os
import re
from datetime import datetime
from typing import List, Optional

from flask import current_app, render_template, request
from werkzeug.utils import secure_filename

from extensions import db
from models import MeasurementRequest, MeasurementWorkflowHistory, Notification, User
from utils.email_utils import schedule_email_notification


class MeasurementServiceError(RuntimeError):
    pass


class MeasurementService:
    def __init__(self, backend_root: Optional[str] = None, upload_root: Optional[str] = None, session=None):
        resolved_backend = backend_root or os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
        default_upload = os.path.join(resolved_backend, "uploads", "measurement")
        self.backend_root = resolved_backend
        self.upload_root = upload_root or default_upload
        self.session = session or db.session

    def normalize_role(self, value: str | None) -> str:
        return value.lower().strip().replace(" ", "_") if value else ""

    def generate_doc_no(self) -> str:
        return self.generate_doc_no_for_context()

    def generate_doc_no_for_context(
        self,
        process: str | None = None,
        line_no: str | None = None,
        tag_no: str | None = None,
        prefix_code: str | None = None,
        line_code_override: str | None = None,
    ) -> str:
        process_code = (process or "").strip().upper()
        explicit_prefix = (prefix_code or "").strip().upper()
        explicit_line_code = (line_code_override or "").strip().upper()
        line_digits = re.sub(r"[^0-9]", "", line_no or "")
        tag_digits = re.sub(r"[^0-9]", "", tag_no or "")

        if (explicit_prefix or process_code) and (explicit_line_code or line_digits) and tag_digits:
            line_code = explicit_line_code or line_digits[-2:].zfill(2)
            tag_code = tag_digits[-3:].zfill(3)
            prefix_root = explicit_prefix or process_code
            if explicit_line_code:
                prefix = f"{prefix_root}-{line_code}-{tag_code}"
            else:
                prefix = f"{prefix_root}-T{line_code}-{tag_code}"

            now = datetime.utcnow()
            month_start = datetime(now.year, now.month, 1)
            if now.month == 12:
                next_month = datetime(now.year + 1, 1, 1)
            else:
                next_month = datetime(now.year, now.month + 1, 1)

            matching = (
                MeasurementRequest.query.filter(MeasurementRequest.doc_no.like(f"{prefix}-%"))
                .filter(MeasurementRequest.created_at >= month_start)
                .filter(MeasurementRequest.created_at < next_month)
                .all()
            )

            last_seq = 0
            for item in matching:
                try:
                    seq = int((item.doc_no or "").split("-")[-1])
                    last_seq = max(last_seq, seq)
                except (TypeError, ValueError):
                    continue
            return f"{prefix}-{last_seq + 1:04d}"

        # Legacy fallback for documents without MFG1-normal context.
        prefix = datetime.utcnow().strftime("MR-%Y%m%d")
        last_request = (
            MeasurementRequest.query.filter(MeasurementRequest.doc_no.like(f"{prefix}-%"))
            .order_by(MeasurementRequest.doc_no.desc())
            .first()
        )
        if last_request:
            try:
                last_seq = int(last_request.doc_no.split("-")[-1])
            except ValueError:
                last_seq = 0
        else:
            last_seq = 0
        return f"{prefix}-{last_seq + 1:03d}"

    def find_measurement(self, identifier: str | None):
        if not identifier:
            return None
        if identifier.isdigit():
            return MeasurementRequest.query.get(int(identifier))
        return MeasurementRequest.query.filter_by(doc_no=identifier).first()

    def ensure_directory(self, path: str) -> None:
        os.makedirs(path, exist_ok=True)

    def save_file(self, file_storage, category: str):
        if not file_storage:
            return None, None

        filename = secure_filename(file_storage.filename or "")
        if not filename:
            return None, None

        timestamp = datetime.utcnow().strftime("%Y%m%d%H%M%S%f")
        name, ext = os.path.splitext(filename)
        stored_name = f"{name}_{timestamp}{ext}"

        target_dir = os.path.join(self.upload_root, category)
        self.ensure_directory(target_dir)

        stored_path = os.path.join(target_dir, stored_name)
        file_storage.save(stored_path)

        relative_path = os.path.relpath(stored_path, self.backend_root).replace("\\", "/")
        return relative_path, filename

    def build_attachment(self, relative_path: str | None, filename: str | None = None) -> dict | None:
        if not relative_path:
            return None
        safe_root = os.path.abspath(self.backend_root)
        abs_path = os.path.abspath(os.path.join(safe_root, relative_path))
        if not abs_path.startswith(safe_root):
            return None
        if not os.path.isfile(abs_path):
            return None
        return {
            "path": abs_path,
            "name": filename or os.path.basename(abs_path),
        }

    def notify_measurement(
        self,
        measurement: MeasurementRequest,
        message: str,
        roles: List[str] | None = None,
        extra_emails: List[str] | None = None,
        attachments: List[dict] | None = None,
    ) -> None:
        roles = roles or []
        extra_emails = extra_emails or []
        attachments = attachments or []
        if not roles and not extra_emails:
            return

        sent: set[str] = set()
        title = f"[Measurement] {measurement.doc_no}"
        front_url = (
            current_app.config.get("FRONTEND_URL")
            or current_app.config.get("FRONTEND_BASE_URL")
            or os.getenv("FRONTEND_URL")
            or os.getenv("FRONTEND_BASE_URL")
            or (request.url_root if request else "http://localhost:5173")
        ).rstrip("/")
        view_path = current_app.config.get("MEASUREMENT_VIEW_PATH") or "/forms/measurement-request"
        if not view_path.startswith("/"):
            view_path = f"/{view_path}"
        view_url = f"{front_url}{view_path}"

        def _record(email: str | None) -> None:
            raw = (email or "").strip()
            if not raw:
                return
            key = raw.lower()
            if key in sent:
                return
            sent.add(key)
            note = Notification(user_email=key, title=title, message=message)
            db.session.add(note)
            try:
                html_body = render_template(
                    "email/measurement_notification.html",
                    measurement=measurement,
                    message=message,
                    view_url=view_url,
                )
                schedule_email_notification(raw, title, message, html_body=html_body, attachments=attachments)
            except Exception as error:
                current_app.logger.warning(
                    "Measurement notification email failed for %s: %s",
                    raw,
                    error,
                )

        if roles:
            for user in User.query.filter(User.role.in_(roles)).all():
                _record(user.email)
        for email in extra_emails:
            _record(email)

    def append_history(
        self,
        measurement: MeasurementRequest,
        stage: str,
        action: str,
        user: User | None = None,
        comment: str | None = None,
    ) -> None:
        entry = MeasurementWorkflowHistory(
            measurement=measurement,
            stage=stage,
            action=action,
            actor_id=user.id if user else None,
            actor_name=user.name if user else None,
            actor_email=user.email if user else None,
            actor_role=self.normalize_role(user.role) if user and user.role else None,
            comment=comment or "",
        )
        db.session.add(entry)

    def serialize(self, measurement: MeasurementRequest, current_role_resolver) -> dict:
        data = measurement.to_dict()
        data["currentRole"] = data.get("currentRole") or current_role_resolver(data.get("status"))
        data["history"] = [entry.to_dict() for entry in measurement.history_entries]
        return data

    @staticmethod
    def _dedupe_text_values(values) -> list[str]:
        result: list[str] = []
        seen: set[str] = set()
        for value in values or []:
            text = str(value or "").strip()
            if not text:
                continue
            key = text.casefold()
            if key in seen:
                continue
            seen.add(key)
            result.append(text)
        return result

    def _load_dashboard_items(self, measurement: MeasurementRequest) -> list[dict]:
        raw_items = measurement.measurement_parameters
        if not raw_items:
            return []

        try:
            parsed = json.loads(raw_items)
        except (TypeError, json.JSONDecodeError):
            return []

        if not isinstance(parsed, list):
            return []

        items: list[dict] = []
        for entry in parsed:
            if isinstance(entry, dict):
                items.append(entry)
            elif isinstance(entry, str):
                items.append({"measurementParameter": entry})
        return items

    def _apply_requester_section_filter(self, query, requester_section: str | None):
        section = str(requester_section or "").strip().upper()
        if not section:
            return query
        return query.filter(MeasurementRequest.requester_section == section)

    def build_summary(self, requester_section: str | None = None):
        summary = {
            "total": 0,
            "pending": 0,
            "receive": 0,
            "return": 0,
            "closed": 0,
            "submitted": 0,
            "qa_in_progress": 0,
            "qa_completed": 0,
            "manager_approved": 0,
            "manager_rejected": 0,
        }
        counts_query = db.session.query(MeasurementRequest.status, db.func.count(MeasurementRequest.id))
        counts_query = self._apply_requester_section_filter(counts_query, requester_section)
        for status, count in counts_query.group_by(MeasurementRequest.status).all():
            key = (status or "").strip()
            summary["total"] += count
            if key in summary:
                summary[key] = count
        return summary

    def get_dashboard(self, limit: int = 100, requester_section: str | None = None) -> dict:
        safe_limit = max(1, min(limit, 300))
        summary = {
            "total": 0,
            "pending": 0,
            "receive": 0,
            "return": 0,
            "closed": 0,
            "submitted": 0,
            "qa_in_progress": 0,
            "qa_completed": 0,
            "manager_approved": 0,
            "manager_rejected": 0,
        }
        counts_query = self.session.query(MeasurementRequest.status, db.func.count(MeasurementRequest.id))
        counts_query = self._apply_requester_section_filter(counts_query, requester_section)
        counts = counts_query.group_by(MeasurementRequest.status).all()
        for status, count in counts:
            key = (status or "").strip()
            summary["total"] += int(count or 0)
            if key in summary:
                summary[key] = int(count or 0)

        requests_query = MeasurementRequest.query.order_by(MeasurementRequest.created_at.desc())
        requests_query = self._apply_requester_section_filter(requests_query, requester_section)
        requests = requests_query.limit(safe_limit).all()
        requests_payload = []
        for req in requests:
            items = self._load_dashboard_items(req)
            process_list = self._dedupe_text_values(
                [entry.get("processCode") or entry.get("process") for entry in items if isinstance(entry, dict)]
            )
            param_list = self._dedupe_text_values(
                [entry.get("measurementParameter") for entry in items if isinstance(entry, dict)]
            )

            if param_list:
                meas_params = param_list
            elif getattr(req, "measurement_type", None):
                meas_params = [req.measurement_type]
            else:
                meas_params = []

            display_process = ", ".join(process_list) if process_list else (req.process or None)

            requests_payload.append({
                "id": req.id,
                "requestNo": req.doc_no,
                "docNo": req.doc_no,
                "requesterName": req.requester_name,
                "department": req.department,
                "partName": req.part_number,
                "line": req.line_no,
                "lineNo": req.line_no,
                "lotNumber": req.lot_number or None,
                "process": display_process,
                "measurementParameters": meas_params,
                "status": req.status,
                "judgmentData": req.judgment_data or None,
                "createdAt": req.created_at.isoformat() if req.created_at else None,
                "updatedAt": req.updated_at.isoformat() if req.updated_at else None,
            })

        return {
            "summary": summary,
            "requests": requests_payload,
        }
