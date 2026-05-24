"""Webhook signature verifier.

Inbound deliveries are signed Stripe-style:

    X-Vego-Signature: t=<unix-seconds>, v1=<lowercase-hex-hmac>

where the MAC is computed as ``HMAC-SHA256(secret, f"{t}.".encode() + body)``.
The timestamp serves as replay protection — requests outside the
tolerance window (default 300 s) are rejected even if the MAC is
otherwise valid.

This module is pure: no I/O, no logging, no exceptions. Callers branch
on the tagged result so a verifier failure maps cleanly to an HTTP
status code (e.g. 400 vs 401).
"""

from __future__ import annotations

import hmac
import re
import time
from collections.abc import Callable
from dataclasses import dataclass
from hashlib import sha256
from typing import Literal

VerifyReason = Literal[
    "missing_t",
    "missing_v1",
    "timestamp_skew",
    "bad_hmac",
    "malformed",
]


@dataclass(frozen=True)
class VerifyResult:
    """Outcome of a webhook signature check.

    ``valid`` is ``True`` only when every check passed. On failure,
    ``reason`` carries a short tag so callers can branch (or surface it
    to the engine via ``WWW-Authenticate``-style headers).
    """

    valid: bool
    reason: VerifyReason | None = None


_HEX_RE = re.compile(r"^[0-9a-f]+$")


def _default_now() -> float:
    return time.time()


def verify_webhook_signature(
    *,
    secret: str,
    body: bytes | str,
    signature_header: str,
    tolerance: int = 300,
    now: Callable[[], float] | None = None,
) -> VerifyResult:
    """Verify a Vego webhook signature.

    Parameters
    ----------
    secret:
        Shared HMAC secret (UTF-8). Must be a non-empty string.
    body:
        Raw request body — bytes-on-the-wire, NOT a JSON-parsed object.
        Accepts ``str`` for convenience; UTF-8 encoded before signing.
    signature_header:
        Raw value of the ``X-Vego-Signature`` header.
    tolerance:
        Replay window in seconds. Default 300 (5 minutes). Set to
        ``0`` only when re-checking historical deliveries.
    now:
        Injectable clock returning Unix seconds (for deterministic
        tests). Defaults to ``time.time()``.

    Returns
    -------
    :class:`VerifyResult`
        Never throws — callers branch on ``valid`` and ``reason``.
    """
    if not isinstance(signature_header, str) or not signature_header:
        return VerifyResult(False, "malformed")
    if not isinstance(secret, str):
        return VerifyResult(False, "malformed")

    # --- parse header --------------------------------------------------
    ts_raw: str | None = None
    v1_raw: str | None = None
    for part in signature_header.split(","):
        trimmed = part.strip()
        if not trimmed:
            continue
        eq = trimmed.find("=")
        if eq <= 0:
            return VerifyResult(False, "malformed")
        key = trimmed[:eq].strip()
        value = trimmed[eq + 1 :].strip()
        if key == "t":
            if ts_raw is not None:
                return VerifyResult(False, "malformed")
            ts_raw = value
        elif key == "v1":
            if v1_raw is not None:
                return VerifyResult(False, "malformed")
            v1_raw = value.lower()
        # Unknown keys are tolerated for forward-compat (future "v2=...").

    if ts_raw is None:
        return VerifyResult(False, "missing_t")
    if not v1_raw:
        return VerifyResult(False, "missing_v1")

    # Strict int parse — reject "12abc" etc.
    try:
        ts = int(ts_raw, 10)
    except ValueError:
        return VerifyResult(False, "malformed")
    if str(ts) != ts_raw:
        return VerifyResult(False, "malformed")

    # SHA-256 hex digest is 64 lowercase hex chars.
    if len(v1_raw) != 64 or not _HEX_RE.match(v1_raw):
        return VerifyResult(False, "malformed")

    # --- replay window ------------------------------------------------
    clock = now or _default_now
    current = clock()
    if abs(current - ts) > tolerance:
        return VerifyResult(False, "timestamp_skew")

    # --- recompute HMAC -----------------------------------------------
    body_bytes = body.encode("utf-8") if isinstance(body, str) else bytes(body)
    signed_payload = f"{ts}.".encode() + body_bytes

    try:
        expected = hmac.new(
            secret.encode("utf-8"),
            signed_payload,
            sha256,
        ).hexdigest()
    except (TypeError, ValueError):
        return VerifyResult(False, "malformed")

    # Constant-time comparison — both digests are 64 lowercase hex chars,
    # so ``compare_digest`` runs in constant time on equal-length inputs.
    if not hmac.compare_digest(expected, v1_raw):
        return VerifyResult(False, "bad_hmac")
    return VerifyResult(True)


__all__ = ["VerifyReason", "VerifyResult", "verify_webhook_signature"]
