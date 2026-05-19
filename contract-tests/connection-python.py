#!/usr/bin/env python
"""Python SDK live-engine connection probe.

Slice-16 + slice-17 contract-test harness — distinct from the JSON
case-driven ``runners/run_python.py`` (which is the canonical reference
matcher, using plain httpx — no SDK import). This script does ONE
thing: instantiate the ``vego_iot_sdk`` package (at
``sdks/python/src/vego_iot_sdk/`` once Agent A's slice-17 work lands)
against the live engine pointed at by ``VEGO_BASE_URL`` and exercise a
representative read endpoint so we know the SDK still speaks the
deployed engine's wire shape.

Exit-code contract (used by CI):
   0   passed, OR the SDK package is missing → SKIP
   1   the engine responded but the SDK could not parse / call it, OR
       any other unexpected failure (network, auth, etc.)

Env:
   VEGO_BASE_URL  (default http://localhost:8000)  engine origin
   VEGO_API_KEY   (REQUIRED)                       long-lived vego_iot_... key
   VEGO_DEVICE_ID (optional)                       if set, also fetch one device

Usage:
   VEGO_API_KEY=vego_iot_... python sdks/contract-tests/connection-python.py
"""

from __future__ import annotations

import asyncio
import inspect
import json
import os
import pathlib
import sys

HERE = pathlib.Path(__file__).resolve().parent
PYTHON_SDK_SRC = HERE.parent / "python" / "src"
SKIP_HINT = (
    "SDK package missing — run "
    '`cd sdks/python && pip install -e ".[dev]"` first'
)


def _load_sdk():
    """Return the imported ``vego_iot_sdk`` module, or ``None`` if missing.

    Slice-17 contract: try the in-repo src layout first (slice-17 Agent A
    lays the package down at ``sdks/python/src/vego_iot_sdk/``), then
    fall back to the system import in case the package was already
    ``pip install -e ".[dev]"``-ed. On ``ModuleNotFoundError`` we print
    a hint and let ``main()`` exit 0 (skipped) — adding the language to
    the matrix before the SDK lands must not break CI.
    """
    # 1) In-repo source layout (sdks/python/src/vego_iot_sdk/__init__.py)
    #    is the slice-17 canonical location. Insert the parent on
    #    sys.path so a bare ``import vego_iot_sdk`` resolves.
    if PYTHON_SDK_SRC.is_dir():
        sys.path.insert(0, str(PYTHON_SDK_SRC))

    # 2) Try the import (covers both the in-repo source and any
    #    previously ``pip install -e .``-installed copy).
    try:
        import vego_iot_sdk  # type: ignore[import-not-found]

        return vego_iot_sdk
    except ModuleNotFoundError:
        sys.stderr.write(SKIP_HINT + "\n")
        return None
    except Exception as err:
        # Package is present but blew up at import time — that IS a
        # bug worth surfacing (treated as a hard fail by ``main()``
        # via the ``sdk is None`` branch being only for missing pkg).
        sys.stderr.write(
            f"Python SDK present at {PYTHON_SDK_SRC / 'vego_iot_sdk'} "
            f"but failed to import: {err}\n"
        )
        return False  # sentinel: distinguishes "import broken" from "missing"


def _assert_read_shape(out: object, label: str) -> None:
    """Accept either a list (collection endpoints) or a ``{data, meta}`` dict."""
    if isinstance(out, list):
        return
    if isinstance(out, dict):
        if "data" in out and "meta" in out:
            return
        if out:  # any non-empty object (e.g. /status)
            return
    raise RuntimeError(
        f"{label}: expected list or {{data, meta}} object, "
        f"got {json.dumps(out, default=str)[:200]}"
    )


def _maybe_await(value):
    """Resolve a result that may be a coroutine, awaitable, or plain value.

    The slice-17 Python SDK is async-first (its docstring describes it
    as an "async REST + WebSocket client"), so the canonical method is
    ``devices.list_async``. We still call ``devices.list`` as a fallback
    in case the SDK also exposes a sync surface — and in either case we
    handle a coroutine return by running it on a fresh event loop.
    """
    if inspect.iscoroutine(value) or inspect.isawaitable(value):
        return asyncio.run(value)
    return value


def _resolve_list_method(devices_ns):
    """Pick the canonical ``devices.list*`` method.

    Per Agent A's slice-17 deliverable the canonical name is
    ``list_async``; we fall back to ``list`` for forward compatibility
    in case the SDK exposes both surfaces.
    """
    for name in ("list_async", "list"):
        fn = getattr(devices_ns, name, None)
        if callable(fn):
            return fn, name
    return None, None


def _resolve_get_method(devices_ns):
    for name in ("get_async", "get"):
        fn = getattr(devices_ns, name, None)
        if callable(fn):
            return fn, name
    return None, None


def _resolve_health_method(health_ns):
    for name in ("healthz_async", "healthz"):
        fn = getattr(health_ns, name, None)
        if callable(fn):
            return fn, name
    return None, None


def main() -> int:
    sdk = _load_sdk()
    if sdk is None:
        # Module not found — soft skip (exit 0), matching the slice-16
        # convention shared by every connection-*.{mjs,php,dart,py} script.
        return 0
    if sdk is False:
        # Import error (package present but broken). Treat as hard fail
        # because it indicates a real defect in Agent A's deliverable.
        return 1

    base_url = (os.environ.get("VEGO_BASE_URL") or "http://localhost:8000").rstrip("/")
    api_key = os.environ.get("VEGO_API_KEY") or ""
    device_id = os.environ.get("VEGO_DEVICE_ID") or ""

    if not api_key:
        sys.stderr.write("VEGO_API_KEY is required (long-lived vego_iot_... token)\n")
        return 1

    # The package's public surface SHOULD expose a ``VegoClient`` class
    # (slice-17 spec). If the upstream package settles on a different
    # name during stabilisation, look it up dynamically rather than
    # hard-coding so the probe stays useful.
    client_cls = (
        getattr(sdk, "VegoClient", None)
        or getattr(sdk, "Client", None)
        or getattr(sdk, "VegoIotClient", None)
    )
    if client_cls is None:
        sys.stderr.write(
            "Python SDK loaded but does not expose VegoClient/Client/VegoIotClient\n"
        )
        return 1

    try:
        client = client_cls(base_url=base_url, api_key=api_key)
    except TypeError:
        # Some clients prefer positional / camelCase kwargs — try the
        # commonly-seen variants before giving up.
        try:
            client = client_cls(base_url, api_key=api_key)
        except Exception as err:
            sys.stderr.write(f"VegoClient construction failed: {err}\n")
            return 1
    except Exception as err:
        sys.stderr.write(f"VegoClient construction failed: {err}\n")
        return 1

    # 1) Health probe — every SDK MUST expose this.
    try:
        health_ns = getattr(client, "health", None)
        if health_ns is None:
            sys.stderr.write(
                "SDK client has no client.health — cannot verify engine reachability\n"
            )
            return 1
        health_fn, _ = _resolve_health_method(health_ns)
        if health_fn is None:
            sys.stderr.write(
                "SDK client.health has no healthz / healthz_async method\n"
            )
            return 1
        h = _maybe_await(health_fn())
        if isinstance(h, dict) and h.get("status") != "ok":
            sys.stderr.write(f"healthz returned unexpected payload: {h}\n")
            return 1
    except Exception as err:
        sys.stderr.write(f"healthz failed at {base_url}: {err}\n")
        return 1

    # 2) Representative read — slice-17 canonical method is
    #    ``client.devices.list_async(limit=1)``.
    try:
        devices_ns = getattr(client, "devices", None)
        if devices_ns is None:
            sys.stderr.write("SDK client has no client.devices — cannot probe read shape\n")
            return 1
        list_fn, list_name = _resolve_list_method(devices_ns)
        if list_fn is None:
            sys.stderr.write(
                "SDK client.devices has no list / list_async — cannot probe read shape\n"
            )
            return 1
        devices = _maybe_await(list_fn(limit=1))
        _assert_read_shape(devices, f"devices.{list_name}")
    except Exception as err:
        sys.stderr.write(f"devices.list_async failed: {err}\n")
        return 1

    # 3) Optional single-device fetch.
    if device_id:
        try:
            get_fn, _ = _resolve_get_method(devices_ns)
            if get_fn is None:
                sys.stderr.write(
                    "SDK client.devices has no get / get_async — cannot fetch device\n"
                )
                return 1
            d = _maybe_await(get_fn(device_id))
            if not (
                (isinstance(d, dict) and "id" in d)
                or (hasattr(d, "id") and d.id)
            ):
                sys.stderr.write(f"devices.get({device_id}) returned no id field: {d}\n")
                return 1
        except Exception as err:
            sys.stderr.write(f"devices.get({device_id}) failed: {err}\n")
            return 1

    sys.stdout.write(f"python: PASS (engine={base_url})\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
