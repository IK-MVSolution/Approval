import json
from typing import Any, Optional

from flask import current_app

from extensions import db
from models import AuditLog


def record_audit_log(
    module: str,
    action: str,
    *,
    actor_email: Optional[str] = None,
    actor_role: Optional[str] = None,
    actor_name: Optional[str] = None,
    reference: Optional[str] = None,
    description: Optional[str] = None,
    metadata: Optional[dict[str, Any]] = None,
    commit: bool = False,
) -> None:
    """
    Persist an audit log entry. This helper swallows exceptions to avoid
    breaking the main flow but writes into the current app logger when issues arise.
    """
    try:
        log = AuditLog(
            module=module,
            action=action,
            actor_email=(actor_email or "").lower() or None,
            actor_role=actor_role,
            actor_name=actor_name,
            reference=reference,
            description=description,
            extra_data=json.dumps(metadata, ensure_ascii=False) if metadata else None,
        )
        db.session.add(log)
        if commit:
            db.session.commit()
    except Exception as exc:
        try:
            current_app.logger.warning("Failed to record audit log: %s", exc)
        except Exception:
            pass
