"""Mock Vego IoT Engine for SDK contract testing.

Implements a faithful subset of the real /api/v1/* surface so every
first-party SDK can prove it speaks the platform's public API the same
way. The shapes here mirror engine Pydantic models and SPA api.ts types.

Design choices:
- Self-contained: only fastapi + uvicorn + httpx required.
- Binds 127.0.0.1:8765 (loopback only, fixed port).
- RFC 7807 error bodies (application/problem+json).
- Idempotency-Key on POST /commands stores + replays the prior response
  for the same key (with X-Idempotency-Replay: true header).
- SSE on GET /events?stream=true sends one heartbeat/sec for 10s, then
  the canonical SSE end marker, then closes — short enough for CI.
- POST /webhooks/test signs `t=<unix>.<body>` with HMAC-SHA256 and
  POSTs to a caller-supplied URL with header
  `X-Vego-Signature: t=<unix>, v1=<hex>`. This matches the engine's
  webhook delivery scheme so every SDK can ship a `verify(signature,
  secret, body)` helper that is wire-compatible with production.

Usage:
    python sdks/contract-tests/mock-server.py
"""
from __future__ import annotations

import asyncio
import hashlib
import hmac
import json
import time
import uuid
from typing import Any

import httpx
from fastapi import FastAPI, Header, HTTPException, Query, Request
from fastapi.responses import JSONResponse, StreamingResponse

PORT = 8765
HOST = "127.0.0.1"

app = FastAPI(title="vego-iot mock", version="contract-test")
MOCK_TWIN_ETAG = '"mock-twin-v3"'
MOCK_DEVICE_ETAG = '"mock-device-v1"'

# ---------------------------------------------------------------------------
# Fixtures — three devices covering the three primary device_kinds.
# Shapes mirror sdks/npm/src/types.ts::Device exactly.
# ---------------------------------------------------------------------------

def live_source(kind: str, at: str | None) -> dict[str, Any]:
    return {"kind": kind, "time": at}


def live_value(value: Any, kind: str, at: str | None) -> dict[str, Any]:
    return {
        "value": value,
        "status": "confirmed" if at else "not_reported",
        "source": live_source(kind, at) if at else None,
        "reported_at": at,
    }


DEVICE_SCOOTER = {
    "id": "11111111-1111-4111-8111-111111111111",
    "imei": "860000000000001",
    "label": "Scooter Alpha",
    "vendor": "omni",
    "adapter_name": "omni.m131_scooter",
    "device_kind": "scooter",
    "hardware_type": "M131",
    "target_mode": "live",
    "last_seen_at": "2026-05-11T12:00:00Z",
    "fw_versions": {"mcu": "1.1.8"},
    "tags": {"fleet": "riyadh-01"},
    "last_battery_soc": 87,
    "last_battery_voltage_v": 54.1,
    "last_lat": 24.7136,
    "last_lng": 46.6753,
    "last_lock_sta": 1,
    "last_charging": False,
    "last_csq": 22,
    "last_error_code": 0,
    "last_iot_vpc": 0,
    "last_event_time": "2026-05-11T12:00:00Z",
    "device_twin": {
        "schema_version": 1,
        "reported": {
        "headlight": live_value("on", "user_behavior", "2026-05-11T11:59:55Z"),
        "rear_light": live_value("off", "user_behavior", "2026-05-11T11:59:55Z"),
        "locks": {
            "vehicle": live_value("locked", "lock_event", "2026-05-11T11:59:58Z"),
            "battery": live_value("locked", "lock_event", "2026-05-11T11:59:58Z"),
        },
        "ride_state": live_value("parked", "heartbeat", "2026-05-11T12:00:00Z"),
        "battery": {
            "soc_pct": 87,
            "voltage_v": 54.1,
            "source": live_source("bms_info", "2026-05-11T12:00:00Z"),
        },
        "charging": live_value(False, "heartbeat", "2026-05-11T12:00:00Z"),
        "signal": {
            "csq": 22,
            "source": live_source("heartbeat", "2026-05-11T12:00:00Z"),
        },
        "gps": {
            "lat": 24.7136,
            "lng": 46.6753,
            "gps_count": 9,
            "hdop": 0.8,
            "speed_kmh": 0,
            "heading_deg": 178,
            "source": live_source("location", "2026-05-11T12:00:00Z"),
        },
        "error": {
            "code": 0,
            "active": False,
            "alarm_type": None,
            "source": live_source("heartbeat", "2026-05-11T12:00:00Z"),
        },
        },
        "desired": {},
        "delta": {},
        "capabilities": {},
        "version": 1,
        "last_reported_at": "2026-05-11T12:00:00Z",
    },
}

DEVICE_EBIKE = {
    "id": "22222222-2222-4222-8222-222222222222",
    "imei": "860000000000002",
    "label": "Ebike Bravo",
    "vendor": "omni",
    "adapter_name": "omni.ebike_v207",
    "device_kind": "ebike",
    "hardware_type": "OC30",
    "target_mode": "simulated",
    "last_seen_at": "2026-05-11T11:55:00Z",
    "fw_versions": {"mcu": "2.0.7"},
    "tags": {"fleet": "riyadh-02"},
    "last_battery_soc": 64,
    "last_battery_voltage_v": 41.2,
    "last_lat": 24.7000,
    "last_lng": 46.6800,
    "last_lock_sta": 0,
    "last_charging": True,
    "last_csq": 18,
    "last_error_code": 0,
    "last_iot_vpc": 0,
    "last_event_time": "2026-05-11T11:55:00Z",
    "device_twin": {
        "schema_version": 1,
        "reported": {
        "headlight": live_value("off", "user_behavior", "2026-05-11T11:54:50Z"),
        "locks": {
            "vehicle": live_value("unlocked", "lock_event", "2026-05-11T11:54:52Z"),
        },
        "ride_state": live_value("parked", "heartbeat", "2026-05-11T11:55:00Z"),
        "battery": {
            "soc_pct": 64,
            "voltage_v": 41.2,
            "source": live_source("bms_info", "2026-05-11T11:55:00Z"),
        },
        "charging": live_value(True, "heartbeat", "2026-05-11T11:55:00Z"),
        "signal": {
            "csq": 18,
            "source": live_source("heartbeat", "2026-05-11T11:55:00Z"),
        },
        "gps": {
            "lat": 24.7,
            "lng": 46.68,
            "source": live_source("location", "2026-05-11T11:55:00Z"),
        },
        "error": {
            "code": 0,
            "active": False,
            "alarm_type": None,
            "source": live_source("heartbeat", "2026-05-11T11:55:00Z"),
        },
        },
        "desired": {},
        "delta": {},
        "capabilities": {},
        "version": 1,
        "last_reported_at": "2026-05-11T11:55:00Z",
    },
}

DEVICE_CABINET = {
    "id": "33333333-3333-4333-8333-333333333333",
    "imei": "860000000000003",
    "label": "Cabinet Charlie",
    "vendor": "omni",
    "adapter_name": "omni.cabinet_swap",
    "device_kind": "unknown",
    "hardware_type": None,
    "target_mode": "live",
    "last_seen_at": None,
    "fw_versions": {"controller": "unknown"},
    "tags": {"location": "lobby"},
    "last_battery_soc": None,
    "last_battery_voltage_v": None,
    "last_lat": 24.7100,
    "last_lng": 46.6750,
    "last_lock_sta": None,
    "last_charging": None,
    "last_csq": None,
    "last_error_code": None,
    "last_iot_vpc": None,
    "last_event_time": None,
    "device_twin": {
        "schema_version": 1,
        "reported": {
        "headlight": live_value("unknown", "backfill", None),
        "locks": {},
        "ride_state": live_value("unknown", "backfill", None),
        "battery": {"soc_pct": None, "voltage_v": None, "source": None},
        "charging": live_value(None, "backfill", None),
        "signal": {"csq": None, "source": None},
        "gps": {
            "lat": 24.71,
            "lng": 46.675,
            "source": live_source("location", None),
        },
        "error": {"code": None, "active": False, "alarm_type": None, "source": None},
        },
        "desired": {},
        "delta": {},
        "capabilities": {},
        "version": 0,
        "last_reported_at": None,
    },
}

DEVICES = [DEVICE_SCOOTER, DEVICE_EBIKE, DEVICE_CABINET]
DEVICES_BY_ID: dict[str, dict[str, Any]] = {d["id"]: d for d in DEVICES}

# Product shape mirrors web/src/lib/api.ts::Product. Single canonical entry.
PRODUCT_M131 = {
    "slug": "omni.m131_scooter",
    "company": "omni",
    "product": "m131_scooter",
    "display_name": "Omni M131 Scooter",
    "description": "Omni Rabbit MQTT JSON V1.1.8 scooter family (M131 / M131-V1.1 / M132).",
    "device_kind": "scooter",
    "hardware_type_codes": ["M131", "M131-V1.1", "M132"],
    "twin_visual": "scooter",
    "lifecycle_state": "active",
    "successor_product": None,
    "data_classification": "internal",
    "retention_days": 365,
    "capabilities": [
        "locate",
        "lock",
        "unlock",
        "ring",
        "power_off",
        "reboot",
        "ota",
    ],
    "bindings": [
        {
            "protocol": "mqtt",
            "version": "v1.1.8",
            "transport": "mqtt",
            "adapter_name": "omni.m131_scooter",
            "docs": [],
        }
    ],
    "smart_rules": [],
    "docs": [],
    "notes": "",
}

# ---------------------------------------------------------------------------
# Idempotency store — POST /commands deduplicates by Idempotency-Key header.
# ---------------------------------------------------------------------------

IDEMPOTENCY_STORE: dict[str, dict[str, Any]] = {}

# ---------------------------------------------------------------------------
# RFC 7807 error helper.
# ---------------------------------------------------------------------------

def problem(status: int, title: str, detail: str, type_: str = "about:blank") -> JSONResponse:
    return JSONResponse(
        status_code=status,
        media_type="application/problem+json",
        content={
            "type": type_,
            "title": title,
            "status": status,
            "detail": detail,
        },
    )


@app.exception_handler(HTTPException)
async def http_exception_handler(_: Request, exc: HTTPException):
    detail = exc.detail if isinstance(exc.detail, str) else json.dumps(exc.detail)
    return problem(exc.status_code, exc.__class__.__name__, detail)


# ---------------------------------------------------------------------------
# Health
# ---------------------------------------------------------------------------

@app.get("/api/v1/healthz")
async def healthz() -> dict[str, str]:
    return {"status": "ok"}


# ---------------------------------------------------------------------------
# Auth
# ---------------------------------------------------------------------------

@app.post("/api/v1/auth/login")
async def login(payload: dict[str, Any]) -> dict[str, Any]:
    email = payload.get("email")
    password = payload.get("password")
    if email == "admin@vego.sa" and password == "test":
        return {
            "access_token": "test-jwt-" + uuid.uuid4().hex,
            "role": "admin",
            "email": email,
        }
    return problem(401, "Unauthorized", "invalid credentials")


# ---------------------------------------------------------------------------
# Devices
# ---------------------------------------------------------------------------

@app.get("/api/v1/devices")
async def list_devices(
    q: str | None = Query(default=None),
    status: str | None = Query(default=None),
    vendor: str | None = Query(default=None),
    device_kind: str | None = Query(default=None),
    imei: str | None = Query(default=None),
    target_mode: str | None = Query(default=None),
    lifecycle: str | None = Query(default=None),
    tag: str | None = Query(default=None),
    sort: str = Query(default="imei"),
    cursor: str | None = Query(default=None),
    offset: int | None = Query(default=None),
    limit: int = Query(default=100),
):
    rows = DEVICES
    if q:
        needle = q.lower()
        rows = [
            d for d in rows
            if needle in " ".join(
                str(d.get(k, "")) for k in ("imei", "label", "vendor", "adapter_name", "device_kind")
            ).lower()
        ]
    if imei:
        rows = [d for d in rows if imei in d.get("imei", "")]
    if status == "online":
        rows = [d for d in rows if d.get("last_seen_at")]
    elif status == "never_seen":
        rows = [d for d in rows if not d.get("last_seen_at")]
    if vendor:
        rows = [d for d in rows if d["vendor"] == vendor]
    if device_kind:
        rows = [d for d in rows if d["device_kind"] == device_kind]
    if target_mode:
        rows = [d for d in rows if d.get("target_mode") == target_mode]
    if lifecycle:
        rows = [d for d in rows if d.get("lifecycle_state", "active") == lifecycle]
    if tag:
        key, _, value = tag.replace(":", "=", 1).partition("=")
        rows = [
            d for d in rows
            if str((d.get("tags") or {}).get(key, "")).lower() == value.lower()
        ]
    if sort.startswith("-"):
        rows = list(reversed(rows))
    start = int(cursor or offset or 0)
    next_cursor = str(start + limit) if start + limit < len(rows) else None
    headers = {"X-Total-Count": str(len(rows))}
    if next_cursor:
        headers["X-Next-Cursor"] = next_cursor
    return JSONResponse(rows[start : start + limit], headers=headers)


@app.get("/api/v1/devices/summary")
async def devices_summary():
    online = sum(1 for d in DEVICES if d.get("last_seen_at"))
    return {
        "total": len(DEVICES),
        "online": online,
        "offline": len(DEVICES) - online,
        "alarmed": 0,
        "charging": 0,
        "low_battery": 0,
        "maintenance": 0,
        "simulated": sum(1 for d in DEVICES if d.get("target_mode") == "simulated"),
        "live": sum(1 for d in DEVICES if d.get("target_mode") == "live"),
        "never_seen": sum(1 for d in DEVICES if not d.get("last_seen_at")),
        "stale": 0,
        "by_vendor": {"tbit": sum(1 for d in DEVICES if d.get("vendor") == "tbit")},
        "by_kind": {"scooter": sum(1 for d in DEVICES if d.get("device_kind") == "scooter")},
        "by_lifecycle": {"active": len(DEVICES)},
    }


@app.post("/api/v1/devices")
async def create_device(request: Request):
    body = await request.json()
    imei = str(body.get("imei") or "")
    if not imei:
        return problem(422, "Validation failed", "imei is required")
    device = {
        "id": str(uuid.uuid4()),
        "imei": imei,
        "label": body.get("label"),
        "vendor": body.get("vendor") or "vego",
        "adapter_name": body.get("adapter_name") or "expected",
        "device_kind": body.get("device_kind") or "unknown",
        "hardware_type": body.get("hardware_type"),
        "target_mode": body.get("target_mode") or "live",
        "last_seen_at": None,
        "fw_versions": {},
        "tags": body.get("tags") or {},
        "device_twin": {"reported": {}, "desired": {}, "delta": {}, "version": 0},
        "lifecycle_state": body.get("lifecycle_state") or "provisioned",
    }
    DEVICES.append(device)
    DEVICES_BY_ID[device["id"]] = device
    return JSONResponse(device, status_code=201, headers={"ETag": MOCK_DEVICE_ETAG})


@app.get("/api/v1/devices/{device_id}")
async def get_device(device_id: str):
    dev = DEVICES_BY_ID.get(device_id)
    if not dev:
        return problem(404, "NotFound", f"device {device_id} not found")
    return dev


@app.get("/api/v1/devices/{device_id}/twin")
async def get_device_twin(device_id: str):
    dev = DEVICES_BY_ID.get(device_id)
    if not dev:
        return problem(404, "NotFound", f"device {device_id} not found")
    return JSONResponse(dev["device_twin"], headers={"ETag": MOCK_TWIN_ETAG})


@app.patch("/api/v1/devices/{device_id}/twin/desired")
async def patch_device_twin_desired(
    device_id: str,
    request: Request,
    if_match: str | None = Header(default=None, alias="If-Match"),
):
    dev = DEVICES_BY_ID.get(device_id)
    if not dev:
        return problem(404, "NotFound", f"device {device_id} not found")
    if not if_match:
        return problem(428, "Precondition Required", "If-Match header is required")
    if if_match != MOCK_TWIN_ETAG:
        return problem(412, "Precondition Failed", "If-Match does not match current twin")
    body = await request.json()
    patch = body.get("patch")
    if not isinstance(patch, dict):
        return problem(422, "Validation failed", "patch must be an object")

    twin = dev["device_twin"]
    desired = dict(twin.get("desired") or {})
    desired.update(patch)
    twin["desired"] = desired
    twin["delta"] = {
        key: value
        for key, value in desired.items()
        if ((twin.get("reported") or {}).get(key) or {}).get("value") != value
    }
    twin["version"] = int(twin.get("version") or 0) + 1
    twin["last_desired_at"] = "2026-05-11T12:00:05Z"
    return JSONResponse(twin, headers={"ETag": MOCK_TWIN_ETAG})


# ---------------------------------------------------------------------------
# Commands
# ---------------------------------------------------------------------------

@app.post("/api/v1/commands")
async def dispatch_command(
    request: Request,
    idempotency_key: str | None = Header(default=None, alias="Idempotency-Key"),
):
    body = await request.json()
    cmd_body = body.get("command") or {}
    # SDKs may put the idempotency key on the command body OR the header.
    key = idempotency_key or cmd_body.get("idempotency_key")

    if key and key in IDEMPOTENCY_STORE:
        prior = IDEMPOTENCY_STORE[key]
        return JSONResponse(
            content=prior,
            headers={"X-Idempotency-Replay": "true", "Idempotency-Replay": "true"},
        )

    ack = {
        "status": "acked",
        "code": 200,
        "detail": "ok",
        "correlation_id": str(uuid.uuid4()),
        "operation_id": 1,
        "latency_ms": 120,
    }
    if key:
        IDEMPOTENCY_STORE[key] = ack
    return ack


# ---------------------------------------------------------------------------
# Events — both list mode (?limit=&offset=) and SSE stream mode.
# ---------------------------------------------------------------------------

@app.get("/api/v1/events")
async def events(
    stream: bool = Query(default=False),
    limit: int = Query(default=50),
    offset: int = Query(default=0),
):
    if stream:
        return StreamingResponse(_sse_heartbeats(), media_type="text/event-stream")

    sample = [
        {
            "id": str(uuid.uuid4()),
            "device_id": DEVICE_SCOOTER["id"],
            "kind": "heartbeat",
            "time": "2026-05-11T12:00:00Z",
            "received_at": "2026-05-11T12:00:01Z",
            "voltage_pct": 87,
            "csq": 22,
            "lock_state": 1,
            "charging": False,
        },
        {
            "id": str(uuid.uuid4()),
            "device_id": DEVICE_SCOOTER["id"],
            "kind": "location",
            "time": "2026-05-11T12:00:05Z",
            "lat": 24.7136,
            "lng": 46.6753,
            "valid": True,
            "source": "gps",
        },
        {
            "id": str(uuid.uuid4()),
            "device_id": DEVICE_SCOOTER["id"],
            "kind": "device_twin.reported.patch",
            "time": "2026-05-11T12:00:06Z",
            "received_at": "2026-05-11T12:00:06Z",
            "device_twin": DEVICE_SCOOTER["device_twin"],
            "patch": {"headlight": DEVICE_SCOOTER["device_twin"]["reported"]["headlight"]},
            "source_event_kind": "location",
            "source_event_id": str(uuid.uuid4()),
            "twin_version": DEVICE_SCOOTER["device_twin"]["version"],
        },
    ]
    return sample[offset : offset + limit]


async def _sse_heartbeats():
    # Ten 1s heartbeats, then a final marker, then EOF. Bounded so CI never
    # has to invent a "wait for some events" timeout policy.
    for i in range(10):
        evt = {
            "kind": "heartbeat",
            "device_id": DEVICE_SCOOTER["id"],
            "seq": i,
            "time": f"2026-05-11T12:00:0{i}Z",
        }
        yield f"event: heartbeat\ndata: {json.dumps(evt)}\n\n".encode()
        await asyncio.sleep(1)
    yield b"event: end\ndata: {\"reason\":\"complete\"}\n\n"


# ---------------------------------------------------------------------------
# Products
# ---------------------------------------------------------------------------

@app.get("/api/v1/products")
async def products():
    return {
        "data": [PRODUCT_M131],
        "meta": {"total": 1, "products": 1, "bindings": 1, "companies": 1},
    }


@app.get("/api/v1/products/{slug}")
async def product_one(slug: str):
    if slug == PRODUCT_M131["slug"]:
        return PRODUCT_M131
    return problem(404, "NotFound", f"product {slug} not found")


# ---------------------------------------------------------------------------
# OTA — single happy-path campaign creation for the admin contract case.
# ---------------------------------------------------------------------------

OTA_JOBS: list[dict[str, Any]] = []


@app.post("/api/v1/ota/jobs")
async def ota_create(payload: dict[str, Any]):
    job = {
        "id": str(uuid.uuid4()),
        "firmware_image_id": payload.get("firmware_image_id", str(uuid.uuid4())),
        "device_id": payload.get("device_id", DEVICE_SCOOTER["id"]),
        "state": "pending",
        "update_type": payload.get("update_type", "firmware"),
        "bytes_done": 0,
        "bytes_total": 0,
        "started_at": "2026-05-11T12:00:00Z",
        "finished_at": None,
        "last_error": None,
    }
    OTA_JOBS.append(job)
    return job


@app.get("/api/v1/ota/jobs")
async def ota_list():
    return OTA_JOBS


# ---------------------------------------------------------------------------
# Webhook test — signs `t=<unix>.<body>` with HMAC-SHA256, then POSTs to
# `target_url` so a receiver SDK can prove its `verify()` helper accepts
# the production signature scheme.
#
# Request body: {"target_url": "...", "secret": "...", "payload": {...}}
# ---------------------------------------------------------------------------

@app.post("/api/v1/webhooks/test")
async def webhook_test(payload: dict[str, Any]):
    target_url = payload.get("target_url")
    secret = payload.get("secret") or "test-secret"
    body_obj = payload.get("payload") or {"event": "ping"}

    if not target_url:
        return problem(400, "BadRequest", "target_url is required")

    body_text = json.dumps(body_obj, separators=(",", ":"), sort_keys=True)
    unix = int(time.time())
    mac = hmac.new(
        secret.encode("utf-8"),
        f"{unix}.{body_text}".encode(),
        hashlib.sha256,
    ).hexdigest()
    sig = f"t={unix}, v1={mac}"

    delivered_status: int | None = None
    delivered_error: str | None = None
    try:
        async with httpx.AsyncClient(timeout=5.0) as cx:
            resp = await cx.post(
                target_url,
                content=body_text,
                headers={
                    "X-Vego-Signature": sig,
                    "Content-Type": "application/json",
                },
            )
            delivered_status = resp.status_code
    except Exception as exc:
        delivered_error = str(exc)

    return {
        "ok": delivered_error is None and (delivered_status or 0) < 400,
        "signature": sig,
        "signed_body": body_text,
        "unix": unix,
        "delivered_status": delivered_status,
        "error": delivered_error,
    }


@app.post("/api/v1/webhook-sink")
async def webhook_sink(_: Request) -> dict[str, bool]:
    return {"ok": True}


# ---------------------------------------------------------------------------
# Entry point
# ---------------------------------------------------------------------------

if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host=HOST, port=PORT, log_level="warning")
