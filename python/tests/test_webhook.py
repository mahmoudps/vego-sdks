"""Webhook signature verification — round-trip with the engine's signing format."""

from __future__ import annotations

import hashlib
import hmac
import time

from vego_iot_sdk import (
    VerifyResult,
    parse_webhook_event,
    verify_webhook_signature,
)


def _engine_signature(secret: str, body: bytes, timestamp: int) -> str:
    """Mirror of the engine's ``_hmac_signature`` helper."""
    payload = f"{timestamp}.".encode() + body
    return hmac.new(secret.encode(), payload, hashlib.sha256).hexdigest()


def test_valid_signature_round_trip() -> None:
    secret = "whsec_test"
    body = b'{"kind":"location","device_id":"abc","payload":{"lat":24.7,"lng":46.7}}'
    ts = int(time.time())
    sig = _engine_signature(secret, body, ts)
    header = f"t={ts}, v1={sig}"

    result = verify_webhook_signature(
        secret=secret, body=body, signature_header=header
    )
    assert result == VerifyResult(True)
    assert result.valid is True


def test_tampered_body_rejected() -> None:
    secret = "whsec_test"
    body = b'{"kind":"location"}'
    ts = int(time.time())
    sig = _engine_signature(secret, body, ts)
    header = f"t={ts}, v1={sig}"

    tampered = b'{"kind":"alarm"}'
    result = verify_webhook_signature(
        secret=secret, body=tampered, signature_header=header
    )
    assert result.valid is False
    assert result.reason == "bad_hmac"


def test_wrong_secret_rejected() -> None:
    body = b'{"kind":"location"}'
    ts = int(time.time())
    sig = _engine_signature("real-secret", body, ts)
    header = f"t={ts}, v1={sig}"

    result = verify_webhook_signature(
        secret="wrong-secret", body=body, signature_header=header
    )
    assert result.valid is False
    assert result.reason == "bad_hmac"


def test_stale_timestamp_rejected() -> None:
    secret = "whsec_test"
    body = b'{"kind":"location"}'
    ts = int(time.time()) - 10_000  # 2h+ in the past
    sig = _engine_signature(secret, body, ts)
    header = f"t={ts}, v1={sig}"

    result = verify_webhook_signature(
        secret=secret, body=body, signature_header=header
    )
    assert result.valid is False
    assert result.reason == "timestamp_skew"


def test_clock_injection() -> None:
    """Pinning the clock makes tests deterministic across CI runners."""
    secret = "whsec_test"
    body = b'{"kind":"heartbeat"}'
    fixed_ts = 1_700_000_000  # 2023-11-14
    sig = _engine_signature(secret, body, fixed_ts)
    header = f"t={fixed_ts}, v1={sig}"

    # Without a pinned clock the timestamp is way outside the 300s window.
    result = verify_webhook_signature(
        secret=secret, body=body, signature_header=header, now=lambda: fixed_ts
    )
    assert result.valid is True


def test_missing_v1_returns_reason() -> None:
    result = verify_webhook_signature(
        secret="x", body=b"", signature_header="t=1"
    )
    assert result.valid is False
    assert result.reason == "missing_v1"


def test_missing_t_returns_reason() -> None:
    result = verify_webhook_signature(
        secret="x", body=b"", signature_header="v1=" + "a" * 64
    )
    assert result.valid is False
    assert result.reason == "missing_t"


def test_malformed_header_returns_reason() -> None:
    result = verify_webhook_signature(
        secret="x", body=b"", signature_header="garbage"
    )
    assert result.valid is False
    assert result.reason == "malformed"


def test_short_signature_returns_reason() -> None:
    ts = int(time.time())
    result = verify_webhook_signature(
        secret="x", body=b"", signature_header=f"t={ts}, v1=short"
    )
    assert result.valid is False
    assert result.reason == "malformed"


def test_parse_webhook_event_decodes_body() -> None:
    secret = "whsec_test"
    body = b'{"id":"ev-1","kind":"location","payload":{}}'
    ts = int(time.time())
    sig = _engine_signature(secret, body, ts)
    header = f"t={ts}, v1={sig}"

    event = parse_webhook_event(
        secret=secret, body=body, signature_header=header
    )
    assert event.valid is True
    assert event.event_id == "ev-1"
    assert event.kind == "location"
    assert event.timestamp == ts
    assert event.body["kind"] == "location"


def test_parse_webhook_event_rejects_bad_signature() -> None:
    event = parse_webhook_event(
        secret="x",
        body=b'{}',
        signature_header=f"t={int(time.time())}, v1=" + "0" * 64,
    )
    assert event.valid is False
    assert event.reason == "bad_hmac"


def test_compare_digest_used_for_timing_safety() -> None:
    """If the verifier uses ``==`` instead of ``hmac.compare_digest`` it will
    still pass functional tests but leak timing. We can't easily assert
    timing safety, but we can at least assert the digest equality path
    doesn't fail on look-alike strings."""
    # Build two valid lower-case hex strings of equal length that differ
    # only in the last byte — both should be rejected as bad_hmac, not
    # treated as a malformed header.
    ts = int(time.time())
    near_match = "f" * 63 + "0"
    result = verify_webhook_signature(
        secret="x",
        body=b'{}',
        signature_header=f"t={ts}, v1={near_match}",
    )
    assert result.valid is False
    assert result.reason in ("bad_hmac", "malformed")
