import json
from datetime import datetime, timedelta

from extensions import db
from models import InternalChangeRequest


def seed_internal_change_demo():
    """สร้างข้อมูลตัวอย่างสำหรับ Internal Change Request"""
    from routes.internal_change import _sync_approval_flow  # lazy import

    samples = [
        {
            "doc_no": "ICR-DEMO-001",
            "control_rank": "A",
            "status": "submitted",
            "current_step": "exec_fgm_review",
            "jnhk_approval": "need",
            "customer_approval_required": True,
            "monitor_required": True,
            "route_plan": {
                "chief": {"name": "Chief A", "email": "chief@example.com"},
                "requestManager": {"name": "Manager A", "email": "manager@example.com"},
                "qaCoordinator": {"name": "QA", "email": "qa@example.com"},
                "relatedManagers": [
                    {"department": "MFG#1", "contactEmail": "mfg1@example.com"},
                    {"department": "ENG#1", "contactEmail": "eng1@example.com"},
                ],
                "customerContact": {"name": "Customer", "email": "customer@example.com"},
            },
        },
        {
            "doc_no": "ICR-DEMO-002",
            "control_rank": "C",
            "status": "in_review",
            "current_step": "customer_approval",
            "jnhk_approval": "no_need",
            "customer_approval_required": True,
            "monitor_required": False,
            "route_plan": {
                "chief": {"name": "Chief B", "email": "chief.b@example.com"},
                "requestManager": {"name": "Manager B", "email": "manager.b@example.com"},
            },
        },
        {
            "doc_no": "ICR-DEMO-003",
            "control_rank": "",
            "status": "draft",
            "current_step": "draft",
            "jnhk_approval": "no_need",
            "customer_approval_required": False,
            "monitor_required": False,
            "route_plan": {},
        },
    ]

    created = 0
    for sample in samples:
        exists = InternalChangeRequest.query.filter_by(doc_no=sample["doc_no"]).first()
        if exists:
            continue
        record = InternalChangeRequest(
            doc_no=sample["doc_no"],
            revision=0,
            requester_name="Demo User",
            requester_email="demo@example.com",
            requester_department="QA",
            issue_date=datetime.utcnow().strftime("%Y-%m-%d"),
            model_name="Demo Model",
            customer_name="Demo Customer",
            part_no="DEMO-PART",
            detail_of_change="Demo data for UAT",
            reason_of_change="Testing workflow",
            control_rank=sample["control_rank"],
            status=sample["status"],
            current_step=sample["current_step"],
            jnhk_approval=sample["jnhk_approval"],
            customer_approval_required=sample["customer_approval_required"],
            monitor_required=sample["monitor_required"],
            route_plan=json.dumps(sample["route_plan"]),
        )
        db.session.add(record)
        db.session.flush()
        _sync_approval_flow(record)
        created += 1

    db.session.commit()
    return created
