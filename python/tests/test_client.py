"""Client smoke tests — exercise construction + the core request path."""

from __future__ import annotations

import httpx
import pytest
import respx
from vego_iot_sdk import (
    VegoAuthError,
    VegoClient,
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
            "adapter_name": "tbit.v103_scooter.mqtt",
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
        await client.devices.list(
            q="scooter",
            status="online",
            vendor="omni",
            target_mode="live",
            cursor="25",
            limit=5,
        )

    req = route.calls[0].request
    assert req.url.params["q"] == "scooter"
    assert req.url.params["status"] == "online"
    assert req.url.params["vendor"] == "omni"
    assert req.url.params["target_mode"] == "live"
    assert req.url.params["cursor"] == "25"
    assert req.url.params["limit"] == "5"


@respx.mock
async def test_devices_summary_and_create(base_url: str) -> None:
    summary_route = respx.get(f"{base_url}/api/v1/devices/summary").mock(
        return_value=httpx.Response(200, json={"total": 1, "online": 0})
    )
    create_route = respx.post(f"{base_url}/api/v1/devices").mock(
        return_value=httpx.Response(
            201,
            json={"id": "device-1", "imei": "8679", "vendor": "omni"},
        )
    )

    async with VegoClient(base_url=base_url, token="jwt") as client:
        summary = await client.devices.summary()
        created = await client.devices.create({"imei": "8679", "vendor": "omni"})

    assert summary_route.called
    assert create_route.called
    assert summary["total"] == 1
    assert created["imei"] == "8679"
    import json as _j

    assert _j.loads(create_route.calls[0].request.content) == {
        "imei": "8679",
        "vendor": "omni",
    }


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


@respx.mock
async def test_devices_patch_twin_desired_sends_if_match(base_url: str) -> None:
    device_id = "0190e000-0000-7000-8000-000000000001"
    route = respx.patch(f"{base_url}/api/v1/devices/{device_id}/twin/desired").mock(
        return_value=httpx.Response(
            200,
            json={"reported": {}, "desired": {"headlight": "on"}, "delta": {}},
        )
    )

    async with VegoClient(base_url=base_url, token="jwt") as client:
        out = await client.devices.patch_twin_desired(
            device_id,
            {"headlight": "on"},
            if_match='"abc"',
        )

    assert route.called
    req = route.calls[0].request
    import json as _j
    assert _j.loads(req.content) == {"patch": {"headlight": "on"}}
    assert req.headers["if-match"] == '"abc"'
    assert out["desired"]["headlight"] == "on"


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


@respx.mock
async def test_commands_use_prefer_transport_and_matrix_helper(base_url: str) -> None:
    dispatch_route = respx.post(f"{base_url}/api/v1/commands").mock(
        return_value=httpx.Response(200, json={"status": "queued", "code": 202})
    )
    matrix_route = respx.get(f"{base_url}/api/v1/command-matrix").mock(
        return_value=httpx.Response(
            200,
            json={
                "data": [
                    {
                        "name": "unlock",
                        "capability": "unlock",
                        "support": "supported",
                        "transports": ["mqtt"],
                        "ack_policy": "requires_ack",
                        "payload_constraints": {},
                        "dangerous": False,
                        "product_slug": "tbit-v103-scooter",
                        "adapter_name": "tbit.v103_scooter.mqtt",
                    }
                ],
                "meta": {"include_blocked": False, "total": 1},
            },
        )
    )

    async with VegoClient(base_url=base_url, token="jwt") as client:
        await client.commands.dispatch("device-1", {"name": "unlock"}, transport="mqtt")
        matrix = await client.commands.matrix(adapter_name="tbit.v103_scooter.mqtt")

    import json as _j
    body = _j.loads(dispatch_route.calls[0].request.content)
    assert body["prefer_transport"] == "mqtt"
    assert "transport" not in body
    assert matrix_route.calls[0].request.url.params["adapter_name"] == "tbit.v103_scooter.mqtt"
    assert client.commands.supports_command(matrix["data"], "unlock") is True
    assert client.commands.supports_command(matrix["data"], "set_led") is False


@respx.mock
async def test_commands_set_led_sends_m131_light_command(base_url: str) -> None:
    route = respx.post(f"{base_url}/api/v1/commands").mock(
        return_value=httpx.Response(200, json={"status": "queued", "code": 202})
    )
    device_id = "0190e000-0000-7000-8000-000000000001"

    async with VegoClient(base_url=base_url, token="jwt") as client:
        out = await client.commands.set_led(device_id, head_light="on")

    import json as _j
    body = _j.loads(route.calls[0].request.content)
    assert body["device_id"] == device_id
    assert body["command"]["name"] == "set_led"
    assert body["command"]["head_light"] == "on"
    assert body["command"]["rear_light"] == "off"
    assert isinstance(body["command"]["idempotency_key"], str)
    assert out["status"] == "queued"


@pytest.mark.parametrize(
    ("method", "kwargs", "expected"),
    [
        ("unlock", {"user_id": 42}, {"name": "unlock", "user_id": 42}),
        ("lock", {}, {"name": "lock"}),
        ("query_external_state", {"target": "oc33_cable"}, {"name": "query_external_state", "target": "oc33_cable"}),
        ("locate", {}, {"name": "locate"}),
        ("wifi_locate", {"scan_seconds": 5}, {"name": "wifi_locate", "scan_seconds": 5}),
        ("set_tracking", {"unlock_interval_sec": 30}, {"name": "set_tracking", "unlock_interval_sec": 30}),
        ("ring", {"times": 2}, {"name": "ring", "times": 2}),
        ("get_status", {}, {"name": "get_status"}),
        ("get_firmware", {"target": "cable_lock"}, {"name": "get_firmware", "target": "cable_lock"}),
        ("get_iccid", {}, {"name": "get_iccid"}),
        ("get_ble_mac", {}, {"name": "get_ble_mac"}),
        ("set_ble_key", {"key": "ABCDEFGH"}, {"name": "set_ble_key", "key": "ABCDEFGH"}),
        ("set_ble_name", {"ble_name": "VEGO"}, {"name": "set_ble_name", "ble_name": "VEGO"}),
        ("set_audio", {"volume": 11}, {"name": "set_audio", "volume": 11}),
        ("set_heartbeat", {"interval_sec": 120}, {"name": "set_heartbeat", "interval_sec": 120}),
        (
            "set_network",
            {"server_addr": "iot.vego.sa", "server_port": 1883},
            {"name": "set_network", "server_addr": "iot.vego.sa", "server_port": 1883},
        ),
        ("set_global", {"movement_sensitivity": 3}, {"name": "set_global", "movement_sensitivity": 3}),
        ("set_ecu", {"speed_mode": 2}, {"name": "set_ecu", "speed_mode": 2}),
        ("set_led", {"head_light": "on"}, {"name": "set_led", "head_light": "on", "rear_light": "off"}),
        (
            "set_rfid",
            {"operation": "add_by_id", "card_id": "A1B2C3D4"},
            {"name": "set_rfid", "operation": "add_by_id", "card_id": "A1B2C3D4"},
        ),
        ("power_off", {}, {"name": "power_off"}),
        ("reboot", {}, {"name": "reboot"}),
        ("transparent", {"dst_id": "01", "index": "1000"}, {"name": "transparent", "dst_id": "01", "index": "1000"}),
        ("iot_cfg_reset", {}, {"name": "iot_cfg_reset"}),
        ("move_vehicle", {"enable": False}, {"name": "move_vehicle", "enable": False}),
        ("beacon_validate", {"result": "valid"}, {"name": "beacon_validate", "result": "valid"}),
        ("query_beacons", {}, {"name": "query_beacons"}),
        (
            "ota_start",
            {"firmware_image_id": "0190e000-0000-7000-8000-000000000002"},
            {"name": "ota_start", "firmware_image_id": "0190e000-0000-7000-8000-000000000002"},
        ),
        ("ota_stop", {}, {"name": "ota_stop"}),
        ("rfid_admin_card", {"operation": "query"}, {"name": "rfid_admin_card", "operation": "query"}),
        ("voice_prompt", {"voice_id": "welcome"}, {"name": "voice_prompt", "voice_id": "welcome"}),
        ("query_param", {"parameters": ["SOFTVERSION"]}, {"name": "query_param", "parameters": ["SOFTVERSION"]}),
        ("set_param", {"values": {"POSITIONT": "60"}}, {"name": "set_param", "values": {"POSITIONT": "60"}}),
        ("geofence_acc", {"enable": True}, {"name": "geofence_acc", "enable": True}),
        ("pause_ride", {}, {"name": "pause_ride"}),
        ("resume_ride", {}, {"name": "resume_ride"}),
        ("force_unlock", {"reason": "qa verification"}, {"name": "force_unlock", "reason": "qa verification"}),
        ("arm_antitheft", {}, {"name": "arm_antitheft"}),
        ("fusion_locate", {}, {"name": "fusion_locate"}),
        (
            "unlock_external",
            {"target": "helmet"},
            {"name": "unlock_external", "target": "helmet"},
        ),
        (
            "lock_external",
            {"target": "battery"},
            {"name": "lock_external", "target": "battery"},
        ),
        (
            "battery_swap",
            {"operation": "unlock"},
            {"name": "battery_swap", "operation": "unlock"},
        ),
    ],
)
@respx.mock
async def test_commands_helpers_send_canonical_names_unchanged(
    base_url: str,
    method: str,
    kwargs: dict[str, object],
    expected: dict[str, object],
) -> None:
    route = respx.post(f"{base_url}/api/v1/commands").mock(
        return_value=httpx.Response(200, json={"status": "queued", "code": 202})
    )
    device_id = "0190e000-0000-7000-8000-000000000001"

    async with VegoClient(base_url=base_url, token="jwt") as client:
        await getattr(client.commands, method)(device_id, **kwargs)

    import json as _j

    body = _j.loads(route.calls[0].request.content)
    assert body["device_id"] == device_id
    assert body["command"] | expected == body["command"]
    assert isinstance(body["command"]["idempotency_key"], str)


def test_command_helper_cases_cover_hardware_matrix() -> None:
    import json
    from pathlib import Path

    matrix_path = Path(__file__).resolve().parents[2] / "contract-tests" / "command-matrix.json"
    matrix = json.loads(matrix_path.read_text(encoding="utf-8"))
    covered = {
        "unlock",
        "lock",
        "query_external_state",
        "locate",
        "wifi_locate",
        "set_tracking",
        "ring",
        "get_status",
        "get_firmware",
        "get_iccid",
        "get_ble_mac",
        "set_ble_key",
        "set_ble_name",
        "set_audio",
        "set_heartbeat",
        "set_network",
        "set_global",
        "set_ecu",
        "set_led",
        "set_rfid",
        "power_off",
        "reboot",
        "transparent",
        "iot_cfg_reset",
        "move_vehicle",
        "beacon_validate",
        "query_beacons",
        "ota_start",
        "ota_stop",
        "rfid_admin_card",
        "voice_prompt",
        "query_param",
        "set_param",
        "geofence_acc",
        "pause_ride",
        "resume_ride",
        "force_unlock",
        "arm_antitheft",
        "fusion_locate",
        "unlock_external",
        "lock_external",
        "battery_swap",
    }
    assert covered == set(matrix["hardware_supported_commands"])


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
