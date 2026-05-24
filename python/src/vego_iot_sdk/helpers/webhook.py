"""High-level webhook decoder.

Wraps :func:`verify_webhook_signature` with JSON parsing + event-shape
extraction so handler functions can write::

    event = parse_webhook_event(
        secret=SECRET,
        body=request.body,
        signature_header=request.headers["x-vego-signature"],
    )
    if not event.valid:
        raise HTTPException(400, event.reason or "bad signature")
    handle(event.kind, event.payload)
"""

from __future__ import annotations

import json
from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Any

from ..lib.webhooks import VerifyResult, verify_webhook_signature


@dataclass
class VerifiedWebhookEvent:
    """Outcome of :func:`parse_webhook_event` — verification + decode in one shot."""

    valid: bool
    reason: str | None = None
    event_id: str | None = None
    kind: str | None = None
    timestamp: int | None = None
    body: dict[str, Any] = field(default_factory=dict)


def parse_webhook_event(
    *,
    secret: str,
    body: bytes | str,
    signature_header: str,
    tolerance: int = 300,
    now: Callable[[], float] | None = None,
) -> VerifiedWebhookEvent:
    """Verify a webhook signature and decode the JSON envelope.

    Returns a :class:`VerifiedWebhookEvent` with ``valid=True`` only
    when the signature checks out **and** the body parses as JSON. On
    any failure the ``reason`` field carries a short tag (matching the
    :class:`VerifyResult` values, with ``"bad_json"`` added).
    """
    result: VerifyResult = verify_webhook_signature(
        secret=secret,
        body=body,
        signature_header=signature_header,
        tolerance=tolerance,
        now=now,
    )
    if not result.valid:
        return VerifiedWebhookEvent(valid=False, reason=result.reason)

    raw_text = body.decode("utf-8") if isinstance(body, (bytes, bytearray)) else body
    try:
        decoded = json.loads(raw_text)
    except (ValueError, TypeError):
        return VerifiedWebhookEvent(valid=False, reason="bad_json")

    if not isinstance(decoded, dict):
        return VerifiedWebhookEvent(valid=False, reason="bad_json")

    # Extract the timestamp from the header so callers don't re-parse it.
    ts_part = next(
        (
            p.split("=", 1)[1].strip()
            for p in signature_header.split(",")
            if p.strip().startswith("t=")
        ),
        None,
    )
    timestamp: int | None
    try:
        timestamp = int(ts_part) if ts_part is not None else None
    except (ValueError, TypeError):
        timestamp = None

    event_id = str(decoded.get("id") or decoded.get("event_id") or "")
    kind = str(decoded.get("kind") or decoded.get("event_type") or decoded.get("type") or "")

    return VerifiedWebhookEvent(
        valid=True,
        event_id=event_id or None,
        kind=kind or None,
        timestamp=timestamp,
        body=decoded,
    )


__all__ = ["VerifiedWebhookEvent", "parse_webhook_event"]
