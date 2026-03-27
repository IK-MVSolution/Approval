from __future__ import annotations

from collections import defaultdict
from datetime import datetime, timedelta
from io import BytesIO
from typing import Dict, Iterable, List, Optional, Set, Tuple

from sqlalchemy import func
from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill

from extensions import db
from models import PrototypeCheckItem, PrototypeDocument, PrototypeSignature, PrototypeAction


class PrototypeServiceError(RuntimeError):
    pass


class PrototypeService:
    ADMIN_ROLES: Set[str] = {"admin", "ifc_manager"}
    CORE_EDITOR_ROLES: Set[str] = {"admin", "ifc_manager", "requester", "ifc_coordinator"}
    SECTION_ORDER = [
        "MFG1",
        "MFG2",
        "ENG1",
        "ENG2",
        "QA",
        "QE",
        "DEV",
        "MCA",
        "POS",
        "SHE",
    ]
    SIGNATURE_ROLE_RULES: Dict[str, Tuple[str, str]] = {
        "mfg1_manager": ("MFG1", "manager"),
        "mfg1_coordinator": ("MFG1", "coordinator"),
        "mfg2_manager": ("MFG2", "manager"),
        "mfg2_coordinator": ("MFG2", "coordinator"),
        "eng1_manager": ("ENG1", "manager"),
        "eng1_coordinator": ("ENG1", "coordinator"),
        "eng2_manager": ("ENG2", "manager"),
        "eng2_coordinator": ("ENG2", "coordinator"),
        "qa_manager": ("QA", "manager"),
        "qa_coordinator": ("QA", "coordinator"),
        "qa_section_manager": ("QA", "manager"),
        "qa_section_coordinator": ("QA", "coordinator"),
        "qa_mgr": ("QA", "manager"),
        "qe_manager": ("QE", "manager"),
        "qe_coordinator": ("QE", "coordinator"),
        "dev_manager": ("DEV", "manager"),
        "dev_coordinator": ("DEV", "coordinator"),
        "mca_manager": ("MCA", "manager"),
        "mca_coordinator": ("MCA", "coordinator"),
        "pos_manager": ("POS", "manager"),
        "pos_coordinator": ("POS", "coordinator"),
        "she_manager": ("SHE", "manager"),
        "she_coordinator": ("SHE", "coordinator"),
    }

    def __init__(self, session=None):
        self.session = session or db.session

    def generate_doc_no(self) -> str:
        year_code = datetime.utcnow().strftime("%y")
        prefix = f"DEV-{year_code}"
        last_doc = (
            PrototypeDocument.query.filter(PrototypeDocument.doc_no.like(f"{prefix}-%"))
            .order_by(PrototypeDocument.doc_no.desc())
            .first()
        )
        if last_doc:
            try:
                last_seq = int(str(last_doc.doc_no).split("-")[-1])
            except (ValueError, IndexError):
                last_seq = 0
        else:
            last_seq = 0
        return f"{prefix}-{last_seq + 1:04d}"

    def normalize_role(self, role: Optional[str]) -> str:
        if not role:
            return ""
        return role.strip().lower().replace(" ", "_")

    def actor_has_signature_scope(self, actor_role: str) -> bool:
        return actor_role in self.ADMIN_ROLES or actor_role in self.SIGNATURE_ROLE_RULES

    def actor_can_sign_section(self, actor_role: str, section_code: str, role_type: str) -> bool:
        if actor_role in self.ADMIN_ROLES:
            return True
        mapped = self.SIGNATURE_ROLE_RULES.get(actor_role)
        if not mapped:
            return False
        mapped_section, mapped_role = mapped
        return mapped_section == section_code and mapped_role == role_type

    def can_edit_core_fields(self, document: PrototypeDocument, actor_role: str) -> bool:
        if actor_role in self.ADMIN_ROLES:
            return True
        if document.status in {"draft"} and actor_role in self.CORE_EDITOR_ROLES:
            return True
        return False

    def apply_check_items(self, document: PrototypeDocument, payload: Iterable[dict]) -> None:
        PrototypeCheckItem.query.filter_by(document_id=document.id).delete()
        for item in payload or []:
            check_item = PrototypeCheckItem(
                document_id=document.id,
                part=(item.get("part") or "part2"),
                group_key=item.get("groupKey") or item.get("group") or "",
                item_no=item.get("itemNo") or 0,
                review_item=item.get("reviewItem"),
                planned_date=item.get("plannedDate"),
                completion_date=item.get("completionDate"),
                responsible_section=item.get("responsibleSection"),
                comments=item.get("comments"),
            )
            db.session.add(check_item)

    def apply_signature_updates(
        self,
        document: PrototypeDocument,
        updates: Iterable[dict],
        actor_role: str,
    ) -> Tuple[bool, List[str]]:
        if not updates:
            return False, []

        if document.status == "completed" and actor_role not in self.ADMIN_ROLES:
            return False, []

        existing: Dict[Tuple[str, str, str], PrototypeSignature] = {
            ((sig.part or "part2"), sig.section_code, sig.role_type): sig for sig in document.signatures
        }
        changed = False
        changed_keys: List[str] = []

        for entry in updates:
            part_key = str(entry.get("part") or "part2").strip() or "part2"
            section_code = (entry.get("sectionCode") or entry.get("section") or "").upper()
            role_type = (entry.get("roleType") or entry.get("role") or "").lower()
            if not section_code or not role_type:
                continue
            if not self.actor_can_sign_section(actor_role, section_code, role_type):
                continue

            signature = existing.get((part_key, section_code, role_type))
            if not signature:
                signature = PrototypeSignature(
                    document_id=document.id,
                    part=part_key,
                    section_code=section_code,
                    role_type=role_type,
                )
                db.session.add(signature)
                existing[(part_key, section_code, role_type)] = signature

            prev_name = signature.signer_name
            prev_date = signature.signed_at
            prev_remark = signature.remark

            if entry.get("signerName") is not None:
                signature.signer_name = entry.get("signerName")
            if entry.get("signedAt") is not None:
                signature.signed_at = entry.get("signedAt")
            if entry.get("remark") is not None:
                signature.remark = entry.get("remark")

            if (
                signature.signer_name != prev_name
                or signature.signed_at != prev_date
                or signature.remark != prev_remark
            ):
                changed = True
                changed_keys.append(f"{part_key}:{section_code}:{role_type}")

        return changed, changed_keys

    def collect_check_items(
        self, document: PrototypeDocument, part: str, group_key: str
    ) -> List[PrototypeCheckItem]:
        return sorted(
            [
                item
                for item in document.check_items
                if (item.part or "part2") == part and (item.group_key or "") == group_key
            ],
            key=lambda item: item.item_no or 0,
        )

    def build_excel_workbook(self, document: PrototypeDocument) -> BytesIO:
        wb = Workbook()
        ws = wb.active
        ws.title = "Prototype Summary"

        ws["A1"] = "Prototype Document"
        ws["A1"].font = Font(size=14, bold=True)
        ws["A2"] = f"Doc No: {document.doc_no}"
        ws["A3"] = f"Part Name: {document.part_name}"
        ws["A4"] = f"Requested by: {document.requester_name}"
        ws["A5"] = f"Status: {document.status}"

        start_row = 7
        ws.merge_cells(start_row=start_row, start_column=1, end_row=start_row, end_column=6)
        ws.cell(row=start_row, column=1).value = "Section Approvals"
        ws.cell(row=start_row, column=1).font = Font(bold=True)
        ws.cell(row=start_row, column=1).alignment = Alignment(horizontal="center")
        ws.cell(row=start_row, column=1).fill = PatternFill("solid", fgColor="cfe2f3")

        ws.append(["Section", "Role", "Signer", "Signed At", "Remark", "Part"])

        for signature in sorted(
            document.signatures, key=lambda sig: (sig.section_code or "", sig.role_type or "")
        ):
            ws.append(
                [
                    signature.section_code,
                    signature.role_type,
                    signature.signer_name,
                    signature.signed_at.isoformat() if signature.signed_at else "",
                    signature.remark,
                    signature.part,
                ]
            )

        stream = BytesIO()
        wb.save(stream)
        stream.seek(0)
        return stream

    def get_dashboard(self, limit: int = 8) -> dict:
        safe_limit = max(1, min(limit, 25))
        status_counts = dict(
            self.session.query(
                PrototypeDocument.status,
                func.count(PrototypeDocument.id),
            )
            .group_by(PrototypeDocument.status)
            .all()
        )
        total = sum(status_counts.values())
        completed = sum(
            count for status, count in status_counts.items() if (status or "").strip().lower() in {"done", "completed"}
        )
        blocked = sum(
            count
            for status, count in status_counts.items()
            if "block" in (status or "") or (status or "").strip().lower() == "rejected"
        )

        projects = (
            PrototypeDocument.query.order_by(
                PrototypeDocument.updated_at.desc().nullslast(),
                PrototypeDocument.created_at.desc().nullslast(),
            )
            .limit(safe_limit)
            .all()
        )
        projects_payload = [
            {
                "id": doc.id,
                "docNo": doc.doc_no,
                "name": doc.program_name or doc.detail or doc.part_no,
                "owner": doc.created_by_name,
                "phase": doc.current_step,
                "status": doc.status,
                "issueDate": doc.issue_date,
                "updatedAt": doc.updated_at.isoformat() if doc.updated_at else None,
            }
            for doc in projects
        ]

        now = datetime.utcnow()
        min_date = now - timedelta(weeks=6)
        docs_for_trend = (
            PrototypeDocument.query.filter(PrototypeDocument.created_at >= min_date).all()
        )
        buckets: dict[str, dict[str, int]] = {}
        for doc in docs_for_trend:
            created = doc.created_at or now
            iso_year, iso_week, _ = created.isocalendar()
            key = f"{iso_year}-W{iso_week:02d}"
            bucket = buckets.setdefault(key, {"week": key, "active": 0, "completed": 0, "blocked": 0})
            status = (doc.status or "").strip()
            if status.lower() in {"done", "completed"}:
                bucket["completed"] += 1
            elif "block" in status or status.lower() == "rejected":
                bucket["blocked"] += 1
            else:
                bucket["active"] += 1

        trend = list(buckets.values())
        trend.sort(key=lambda item: item["week"])

        activities = (
            PrototypeAction.query.order_by(PrototypeAction.created_at.desc())
            .limit(6)
            .all()
        )
        activity_payload = []
        for action in activities:
            doc = action.document
            activity_payload.append(
                {
                    "id": action.id,
                    "docNo": doc.doc_no if doc else None,
                    "action": action.action,
                    "actor": action.actor_name,
                    "message": action.note or action.action or "",
                    "timestamp": action.created_at.isoformat() if action.created_at else None,
                }
            )

        return {
            "summary": {
                "total": int(total),
                "active": int(total - completed),
                "completed": int(completed),
                "blocked": int(blocked),
                "overdue": 0,
            },
            "projects": projects_payload,
            "trend": trend,
            "activities": activity_payload,
        }
