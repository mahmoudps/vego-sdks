"""Client smoke tests — exercise construction + the core request path."""

from __future__ import annotations

import httpx
import pytest
import respx

from vego_iot_sdk import (
    VegoAuthError,
    VegoClient,
    VegoError,
    VegoNotFoundError,
    VegoServerError,
    retry,
)


@pytest.fixture
def base_url() -> str:
    return "https://app.iot.vego.sa"


# --- construction ---------------------------------------------------------


def test_construct_with_token_only(base_url: str) -> None:
    client = VegoClient(base_url=base_url, token="jwt-here")
    assert client.token == "jwt-here"
    assert client.base_url == "https://app.iot.vego.sa"


def test_construct_with_api_key(base_url: str) -> None:
    client = VegoClient(base_url=base_url, api_key="vego_iot_abc")
    assert client.token == "vego_iot_abc"


def test_reject_both_token_and_api_key(base_url: str) -> None:
    with pytest.raises(ValueError, match="either"):
        VegoClient(base_url=base_url, token="jwt", api_key="vego_iot_abc")


def test_reject_missing_base_url() -> None:
    with pytest.raises(ValueError, match="base_url"):
        VegoClient(base_url="")


def test_trailing_slash_stripped() -> None:
    client = VegoClient(base_url="https://app.iot.vego.sa///", token="x")
    assert client.base_url == "https://app.iot.vego.sa"


def test_set_token_clears_auth(base_url: str) -> None:
    client = VegoClient(base_url=base_url, token="jwt")
    client.set_token(None)
    assert client.token is None


# --- devices: parse list response ----------------------------------------


@respx.mock
async def test_devices_list_parses_response(base_url: str) -> None:
    devices_payload = [
        {
            "id": "0190e000-0000-7000-8000-000000000001",
            "imei": "352161080000001",
            "label": "S-001",
            "vendor": "tbit",
            "adapter_name": "tbit-tcp",
            "device_kind": "scooter",
            "hardware_type": "tbit-h",
            "target_mode": "live",
            "last_seen_at": "2026-05-12T10:00:00Z",
            "fw_versions": {"mcu": "1.2.3"},
            "tags": {},
        }
    ]
    route = respx.get(f"{base_url}/api/v1/devices").mock(
        return_value=httpx.Response(200, json=devices_payload)
    )

    async with VegoClient(base_url=base_url, token="jwt") as client:
        out = await client.devices.list()

    assert route.called
    assert isinstance(out, list) and len(out) == 1
    assert out[0]["id"] == "0190e000-0000-7000-8000-000000000001"
    assert out[0]["vendor"] == "tbit"
    # Authorization header carried.
    req = route.calls[0].request
    assert req.headers["authorization"] == "Bearer jwt"


@respx.mock
async def test_devices_list_passes_query(base_url: str) -> None:
    route = respx.get(f"{base_url}/api/v1/devices").mock(
        return_value=httpx.Response(200, json=[])
    )

    async with VegoClient(base_url=base_url, token="jwt") as client:
        await client.devices.list(vendor="omni", limit=5)

    req = route.calls[0].request
    assert req.url.params["vendor"] == "omni"
    assert req.url.params["limit"] == "5"


# --- devices: PATCH ------------------------------------------------------


@respx.mock
async def test_devices_update_sends_body(base_url: str) -> None:
    device_id = "0190e000-0000-7000-8000-000000000001"
    route = respx.patch(f"{base_url}/api/v1/devices/{device_id}").mock(
        return_value=httpx.Response(
            200,
            json={"id": device_id, "label": "new-label", "tags": {"zone": "A"}},
        )
    )

    async with VegoClient(base_url=base_url, token="jwt") as client:
        out = await client.devices.update(device_id, {"label": "new-label"})

    assert route.called
    req = route.calls[0].request
    import json as _j
    assert _j.loads(req.content) == {"label": "new-label"}
    assert out["label"] == "new-label"


# --- error mapping -------------------------------------------------------


@respx.mock
async def test_401_raises_auth_error(base_url: str) -> None:
    respx.get(f"{base_url}/api/v1/devices").mock(
        return_value=httpx.Response(401, json={"detail": "Token expired"})
    )

    async with VegoClient(base_url=base_url, token="jwt") as client:
        with pytest.raises(VegoAuthError) as info:
            await client.devices.list()
    assert info.value.status == 401
    assert "expired" in info.value.detail.lower()


@respx.mock
async def test_403_raises_auth_error(base_url: str) -> None:
    respx.get(f"{base_url}/api/v1/devices").mock(
        return_value=httpx.Response(403, json={"detail": "scope missing"})
    )

    async with VegoClient(base_url=base_url, token="jwt") as client:
        with pytest.raises(VegoAuthError):
            await client.devices.list()


@respx.mock
async def test_404_raises_not_found(base_url: str) -> None:
    device_id = "00000000-0000-0000-0000-000000000000"
    respx.get(f"{base_url}/api/v1/devices/{device_id}").mock(
        return_value=httpx.Response(404, json={"detail": "device not found"})
    )

    async with VegoClient(base_url=base_url, token="jwt") as client:
        with pytest.raises(VegoNotFoundError) as info:
            await client.devices.get(device_id)
    assert info.value.status == 404


@respx.mock
async def test_500_raises_server_error(base_url: str) -> None:
    respx.get(f"{base_url}/api/v1/devices").mock(
        return_value=httpx.Response(500, json={"detail": "boom"})
    )

    async with VegoClient(base_url=base_url, token="jwt") as client:
        with pytest.raises(VegoServerError):
            await client.devices.list()


# --- retry decorator: retries 503 up to N times --------------------------


@respx.mock
async def test_retry_decorator_recovers_after_503(base_url: str) -> None:
    route = respx.get(f"{base_url}/api/v1/devices").mock(
        side_effect=[
            httpx.Response(503, json={"detail": "unavailable"}),
            httpx.Response(503, json={"detail": "unavailable"}),
            httpx.Response(200, json=[{"id": "ok", "imei": "x"}]),
        ]
    )

    @retry(max_attempts=5, base_ms=1, cap_ms=1, jitter="none")
    async def fetch(client: VegoClient) -> list[dict]:
        return await client.devices.list()

    async with VegoClient(base_url=base_url, token="jwt") as client:
        out = await fetch(client)

    assert route.call_count == 3
    assert out[0]["id"] == "ok"


@respx.mock
async def test_retry_decorator_gives_up_after_max(base_url: str) -> None:
    respx.get(f"{base_url}/api/v1/devices").mock(
        return_value=httpx.Response(503, json={"detail": "down"})
    )

    @retry(max_attempts=3, base_ms=1, cap_ms=1, jitter="none")
    async def fetch(client: VegoClient) -> list[dict]:
        return await client.devices.list()

    async with VegoClient(base_url=base_url, token="jwt") as client:
        with pytest.raises(VegoServerError):
            await fetch(client)


# --- low-level request escape hatch --------------------------------------


@respx.mock
async def test_low_level_request(base_url: str) -> None:
    respx.get(f"{base_url}/api/v1/anything").mock(
        return_value=httpx.Response(200, json={"ok": True})
    )

    async with VegoClient(base_url=base_url, token="jwt") as client:
        out = await client.request("GET", "/api/v1/anything")
    assert out == {"ok": True}


# --- commands: idempotency key auto-fill ---------------------------------


@respx.mock
async def test_commands_dispatch_auto_idempotency(base_url: str) -> None:
    route = respx.post(f"{base_url}/api/v1/commands").mock(
        return_value=httpx.Response(200, json={"status": "queued"})
    )
    device_id = "0190e000-0000-7000-8000-000000000001"

    async with VegoClient(base_url=base_url, token="jwt") as client:
        out = await client.commands.dispatch(device_id, {"name": "unlock"})

    import json as _j
    body = _j.loads(route.calls[0].request.content)
    assert body["device_id"] == device_id
    assert body["command"]["name"] == "unlock"
    assert isinstance(body["command"]["idempotency_key"], str)
    assert len(body["command"]["idempotency_key"]) >= 32  # UUID-ish
    assert out["status"] == "queued"


@respx.mock
async def test_commands_dispatch_respects_caller_idempotency(base_url: str) -> None:
    route = respx.post(f"{base_url}/api/v1/commands").mock(
        return_value=httpx.Response(200, json={"status": "queued"})
    )
    device_id = "0190e000-0000-7000-8000-000000000001"

    async with VegoClient(base_url=base_url, token="jwt") as client:
        await client.commands.dispatch(
            device_id,
            {"name": "unlock", "idempotency_key": "fixed-key-123"},
        )

    import json as _j
    body = _j.loads(route.calls[0].request.content)
    assert body["command"]["idempotency_key"] == "fixed-key-123"


# --- health probe used by the contract test ------------------------------


@respx.mock
async def test_health_healthz(base_url: str) -> None:
    respx.get(f"{base_url}/api/v1/healthz").mock(
        return_value=httpx.Response(200, json={"status": "ok"})
    )
    async with VegoClient(base_url=base_url, token="jwt") as client:
        out = await client.health.healthz()
    assert out == {"status": "ok"}


@respx.mock
async def test_geofences_cover_status_and_simulate(base_url: str) -> None:
    geofence_id = "0190e000-0000-7000-8000-0000000000aa"
    routes = {
        "list": respx.get(f"{base_url}/api/v1/geofences").mock(
            return_value=httpx.Response(200, json={"data": [{"id": geofence_id}]})
        ),
        "get": respx.get(f"{base_url}/api/v1/geofences/{geofence_id}").mock(
            return_value=httpx.Response(200, json={"id": geofence_id})
        ),
        "status": respx.get(f"{base_url}/api/v1/geofences/status").mock(
            return_value=httpx.Response(200, json=[])
        ),
        "status_for": respx.get(f"{base_url}/api/v1/geofences/{geofence_id}/status").mock(
            return_value=httpx.Response(200, json=[])
        ),
        "simulate": respx.post(f"{base_url}/api/v1/geofences/{geofence_id}/simulate").mock(
            return_value=httpx.Response(200, json={"inside": True, "matched_rules": []})
        ),
        "update": respx.patch(f"{base_url}/api/v1/geofences/{geofence_id}").mock(
            return_value=httpx.Response(200, json={"id": geofence_id})
        ),
        "delete": respx.delete(f"{base_url}/api/v1/geofences/{geofence_id}").mock(
            return_value=httpx.Response(200, json={"status": "deleted"})
        ),
    }

    async with VegoClient(base_url=base_url, token="jwt") as client:
        assert await client.geofences.list() == [{"id": geofence_id}]
        await client.geofences.get(geofence_id)
        await client.geofences.status()
        await client.geofences.status_for(geofence_id)
        await client.geofences.simulate(geofence_id, {"lat": 24.7, "lng": 46.6})
        await client.geofences.update(
            geofence_id,
            {"name": "zone", "polygon": {}},
            if_match='"abc"',
        )
        await client.geofences.delete(geofence_id, if_match='"abc"')

    assert all(route.called for route in routes.values())
    assert routes["update"].calls[0].request.headers["if-match"] == '"abc"'
    assert routes["delete"].calls[0].request.headers["if-match"] == '"abc"'
