from __future__ import annotations

from typing import Any, Mapping, Optional


def pick_payload_value(payload: Mapping[str, Any], first_key: str, second_key: Optional[str] = None) -> Any:
    """
    Match the original behavior: `payload.get(first_key) or payload.get(second_key)`.
    This preserves falsy-but-not-None values coming from the second key.
    """
    first_val = payload.get(first_key)
    if second_key is None:
        return first_val
    return first_val or payload.get(second_key)

