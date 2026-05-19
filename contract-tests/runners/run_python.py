"""Python contract runner — canonical reference implementation.

Walks every JSON case in `../cases/` and validates the mock server's
response against the declared `expect`. This runner does NOT import any
SDK package — it asserts the wire contract with raw httpx. The pure-HTTP
behavior demonstrated here is what each SDK's own tests/ suite is
expected to reproduce through its typed surface.

Exit code is non-zero on any failed case so CI can gate on it.

Usage:
    python sdks/contract-tests/runners/run_python.py
"""
from __future__ import annotations

import hashlib
import hmac
import json
import os
import sys
import time
from pathlib import Path
from typing import Any

import httpx

BASE_URL = os.environ.get("VEGO_MOCK_URL", "http://127.0.0.1:8765")
CASES_DIR = Path(__file__).resolve().parent.parent / "cases"


# ---------------------------------------------------------------------------
# Matcher — "*" means "any non-empty value". Used by every runner; we keep
# the spec terse here and translate into the other languages by hand.
# ---------------------------------------------------------------------------

def matches(actual: Any, spec: Any) -> tuple[bool, str]:
    """Return (ok, reason) — reason is empty on success."""
    if spec == "*":
        if actual is None:
            return False, "expected non-empty value, got null"
        if isinstance(actual, (str, list, dict)) and len(actual) == 0:
            return False, "expected non-empty value, got empty"
        return True, ""

    if isinstance(spec, dict):
        if not isinstance(actual, dict):
            return False, f"expected object, got {type(actual).__name__}"
        for k, sub_spec in spec.items():
            if k not in actual:
                return False, f"missing key '{k}'"
            ok, why = matches(actual[k], sub_spec)
            if not ok:
                return False, f"key '{k}': {why}"
        return True, ""

    if isinstance(spec, list):
        if not isinstance(actual, list) or len(actual) != len(spec):
            return False, "list length mismatch"
        for i, (a, s) in enumerate(zip(actual, spec, strict=True)):
            ok, why = matches(a, s)
            if not ok:
                return False, f"index {i}: {why}"
        return True, ""

    if actual == spec:
        return True, ""
    return False, f"expected {spec!r}, got {actual!r}"


# ---------------------------------------------------------------------------
# Case execution.
# ---------------------------------------------------------------------------

def run_case(client: httpx.Client, case: dict[str, Any]) -> tuple[bool, str]:
    req = case["request"]
    expect = case["expect"]
    method = req["method"].upper()
    path = req["path"]
    headers = dict(req.get("headers") or {})

    # SSE handler is dedicated below.
    if req.get("mode") == "sse":
        return run_sse(client, req, expect)

    body = req.get("body")
    resp = client.request(method, path, headers=headers, json=body)

    if resp.status_code != expect["status"]:
        return False, f"status {resp.status_code} != {expect['status']} (body={resp.text[:200]})"

    if (ct := expect.get("content_type")):
        actual_ct = resp.headers.get("content-type", "")
        if ct not in actual_ct:
            return False, f"content-type '{actual_ct}' missing '{ct}'"

    if (hh := expect.get("header_has")):
        for k, v in hh.items():
            got = resp.headers.get(k.lower()) or resp.headers.get(k)
            if got != v:
                return False, f"header {k!r}: expected {v!r}, got {got!r}"

    payload = resp.json() if "json" in resp.headers.get("content-type", "") else resp.text

    if expect.get("body_is_array"):
        if not isinstance(payload, list):
            return False, f"expected array body, got {type(payload).__name__}"
        if (bl := expect.get("body_length")) is not None and len(payload) != bl:
            return False, f"body length {len(payload)} != {bl}"
        if (item_spec := expect.get("body_array_item_has")):
            for i, item in enumerate(payload):
                ok, why = matches(item, item_spec)
                if not ok:
                    return False, f"item {i}: {why}"

    if (bh := expect.get("body_has")):
        ok, why = matches(payload, bh)
        if not ok:
            return False, why

    if (ba := expect.get("body_array_at")):
        nested = payload
        for part in (ba["path"].split(".") if ba.get("path") else []):
            if not isinstance(nested, dict) or part not in nested:
                return False, f"body_array_at path '{ba['path']}': missing '{part}'"
            nested = nested[part]
        if not isinstance(nested, list):
            return False, f"body_array_at: '{ba['path']}' is not a list"
        if (ml := ba.get("min_length")) is not None and len(nested) < ml:
            return False, f"body_array_at length {len(nested)} < {ml}"
        if (item_spec := ba.get("item_has")):
            ok, why = matches(nested[0], item_spec)
            if not ok:
                return False, f"body_array_at[0]: {why}"

    if (sc := expect.get("signature_check")):
        # Re-derive HMAC and compare with the signature the server emitted.
        secret = (body or {}).get(sc["secret_from_request_body"])
        signature = payload.get(sc["signature_field"])
        signed_body = payload.get(sc["signed_body_field"])
        if not (secret and signature and signed_body):
            return False, "signature_check: missing one of secret/signature/signed_body"
        # signature format: "t=<unix>, v1=<hex>"
        parts = dict(p.strip().split("=", 1) for p in signature.split(","))
        unix = parts.get("t")
        v1 = parts.get("v1")
        if not (unix and v1):
            return False, f"signature_check: malformed signature '{signature}'"
        expected = hmac.new(
            secret.encode("utf-8"),
            f"{unix}.{signed_body}".encode(),
            hashlib.sha256,
        ).hexdigest()
        if not hmac.compare_digest(expected, v1):
            return False, f"signature_check: HMAC mismatch (got {v1}, want {expected})"

    # Follow-up call (e.g. pagination next page).
    if (fu := case.get("follow_up")):
        ok, why = run_case(client, {"request": fu["request"], "expect": fu["expect"]})
        if not ok:
            return False, f"follow_up: {why}"

    return True, ""


def run_sse(client: httpx.Client, req: dict, expect: dict) -> tuple[bool, str]:
    """Stream the SSE endpoint, count events, verify the terminal event."""
    deadline = time.time() + float(req.get("max_seconds", 12))
    events = []
    terminal = None
    with client.stream("GET", req["path"], headers=req.get("headers") or {}) as resp:
        if resp.status_code != expect["status"]:
            return False, f"sse status {resp.status_code}"
        if expect.get("content_type") not in (resp.headers.get("content-type") or ""):
            return False, f"sse content-type {resp.headers.get('content-type')}"
        current_event = None
        for line in resp.iter_lines():
            if time.time() > deadline:
                return False, "sse deadline exceeded"
            if not line:
                if current_event is not None:
                    events.append(current_event)
                    if current_event == expect.get("sse_terminal_event"):
                        terminal = current_event
                        break
                    current_event = None
                continue
            if line.startswith("event:"):
                current_event = line.split(":", 1)[1].strip()
            # data: lines are accepted but not inspected in this case.

    if (m := expect.get("sse_min_events")) is not None and len(events) < m:
        return False, f"sse events {len(events)} < {m}"
    if (term := expect.get("sse_terminal_event")) and terminal != term:
        return False, f"sse terminal event '{terminal}' != '{term}'"
    return True, ""


# ---------------------------------------------------------------------------
# Entry point.
# ---------------------------------------------------------------------------

def main() -> int:
    files = sorted(CASES_DIR.glob("*.json"))
    if not files:
        print(f"no case files found in {CASES_DIR}", file=sys.stderr)
        return 2

    failures: list[tuple[str, str]] = []
    with httpx.Client(base_url=BASE_URL, timeout=15.0) as client:
        for f in files:
            case = json.loads(f.read_text(encoding="utf-8"))
            ok, why = run_case(client, case)
            mark = "PASS" if ok else "FAIL"
            print(f"[{mark}] {case['id']:40s}  {case['title']}")
            if not ok:
                print(f"        reason: {why}")
                failures.append((case["id"], why))

    if failures:
        print(f"\n{len(failures)} case(s) failed.", file=sys.stderr)
        return 1
    print(f"\nAll {len(files)} cases passed.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
