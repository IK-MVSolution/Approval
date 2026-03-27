from __future__ import annotations

from typing import Dict, List

from models import FlowAccessRule, User

FLOW_CATALOG = [
    {"key": "import-cleanroom", "title": "Import Clean Room Flow", "path": "/forms/import-cleanroom"},
    {"key": "internal-change", "title": "Internal Change Approval", "path": "/forms/internal-change"},
    {"key": "prototype", "title": "New Prototype Flow", "path": "/forms/new-prototype"},
    {"key": "measurement", "title": "Request Measurement Data", "path": "/forms/measurement-request"},
    {"key": "adhesive", "title": "Adhesive Flow (MFG2)", "path": "/forms/adhesive"},
    {"key": "nozzle", "title": "Nozzle Request Form", "path": "/forms/nozzle"},
    {"key": "material-withdraw", "title": "Program Withdraw Material Flow", "path": "/forms/material-withdraw"},
]

ACTIONS = {
    "view": "can_view",
    "request": "can_request",
    "approve": "can_approve",
}


def _can_request_for_flow(rule: FlowAccessRule | None, flow_key: str) -> bool:
    if not rule:
        return False
    if bool(getattr(rule, "can_request", False)):
        return True
    return flow_key == "internal-change" and bool(getattr(rule, "can_approve", False))


def _flow_has_rules(flow_key: str) -> bool:
    return (
        FlowAccessRule.query.filter_by(flow_key=flow_key, active=True).limit(1).first()
        is not None
    )


def _has_any_active_rules() -> bool:
    return FlowAccessRule.query.filter_by(active=True).limit(1).first() is not None


def has_flow_access(user: User, flow_key: str, action: str = "view") -> bool:
    if not user:
        return False

    action_field = ACTIONS.get(action, "can_view")

    if (user.role or "").lower() == "admin":
        return True

    has_any_rules = _has_any_active_rules()
    has_flow_rules = _flow_has_rules(flow_key)
    if not has_any_rules:
        # Legacy mode before matrix setup: allow all flows.
        return True
    if not has_flow_rules:
        # Matrix mode: flow without assignments is hidden/denied by default.
        return False

    rule = FlowAccessRule.query.filter_by(
        flow_key=flow_key,
        user_id=user.id,
        active=True,
    ).first()
    if not rule:
        return False
    if action == "request":
        return _can_request_for_flow(rule, flow_key)
    return bool(getattr(rule, action_field, False))


def list_user_flow_access(user: User) -> List[Dict]:
    catalog = []
    if not user:
        return catalog

    has_any_rules = _has_any_active_rules()
    for flow in FLOW_CATALOG:
        flow_key = flow["key"]
        if (user.role or "").lower() == "admin":
            can_view = can_request = can_approve = True
        else:
            has_flow_rules = _flow_has_rules(flow_key)
            if not has_any_rules:
                can_view = True
                can_request = True
                can_approve = False
                responsibility = None
            elif not has_flow_rules:
                can_view = False
                can_request = False
                can_approve = False
                responsibility = None
            else:
                rule = FlowAccessRule.query.filter_by(
                    flow_key=flow_key,
                    user_id=user.id,
                    active=True,
                ).first()
                can_view = bool(rule and rule.can_view)
                can_request = _can_request_for_flow(rule, flow_key)
                can_approve = bool(rule and rule.can_approve)
                responsibility = rule.responsibility if rule else None

        if (user.role or "").lower() == "admin":
            responsibility = None

        catalog.append(
            {
                "flowKey": flow_key,
                "title": flow["title"],
                "path": flow["path"],
                "canView": can_view,
                "canRequest": can_request,
                "canApprove": can_approve,
                "responsibility": responsibility,
            }
        )

    return catalog
