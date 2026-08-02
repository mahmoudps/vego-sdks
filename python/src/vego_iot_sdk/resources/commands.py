"""``/commands/*`` — canonical command dispatch + schema introspection."""

from __future__ import annotations

import uuid
from typing import TYPE_CHECKING, Any, Literal

from ..types import UUID, CommandAck, CommandMatrixEntry, CommandMatrixResponse

if TYPE_CHECKING:
    from ..client import VegoClient


Transport = Literal["tcp", "tcp_binary", "mqtt", "ble"]
LightState = Literal["off", "on", "flash"]
ExternalLockTarget = Literal["battery", "cable", "helmet", "hub"]
ExternalStateTarget = Literal["battery", "cable", "helmet", "hub", "oc33_cable"]
FirmwareTarget = Literal["iot", "cable_lock", "ble", "ecu"]


class CommandsResource:
    """Dispatch canonical commands to any device the SDK can reach."""

    def __init__(self, client: VegoClient) -> None:
        self._client = client

    async def dispatch(
        self,
        device_id: UUID,
        command: dict[str, Any],
        *,
        transport: Transport | None = None,
    ) -> CommandAck:
        """POST ``/api/v1/commands`` — fan-out the command to the device.

        The SDK synthesises an ``idempotency_key`` when the caller omits
        one so retries from the same logical operation are safe (the
        engine de-duplicates on it within a 60-second window).
        """
        cmd = dict(command)
        cmd.setdefault("idempotency_key", str(uuid.uuid4()))
        body: dict[str, Any] = {"device_id": device_id, "command": cmd}
        if transport is not None:
            body["prefer_transport"] = transport
        return await self._client._request(
            "POST", "/api/v1/commands", json=body
        )

    async def unlock(
        self,
        device_id: UUID,
        *,
        user_id: int = 0,
        reset_ride_time: bool = True,
        transport: Transport | None = None,
    ) -> CommandAck:
        return await self.dispatch(
            device_id,
            {
                "name": "unlock",
                "user_id": user_id,
                "reset_ride_time": reset_ride_time,
            },
            transport=transport,
        )

    async def lock(
        self,
        device_id: UUID,
        *,
        transport: Transport | None = None,
    ) -> CommandAck:
        return await self.dispatch(device_id, {"name": "lock"}, transport=transport)

    async def unlock_external(
        self,
        device_id: UUID,
        *,
        target: ExternalLockTarget,
        transport: Transport | None = None,
    ) -> CommandAck:
        return await self.dispatch(
            device_id,
            {"name": "unlock_external", "target": target},
            transport=transport,
        )

    async def lock_external(
        self,
        device_id: UUID,
        *,
        target: ExternalLockTarget,
        transport: Transport | None = None,
    ) -> CommandAck:
        return await self.dispatch(
            device_id,
            {"name": "lock_external", "target": target},
            transport=transport,
        )

    async def query_external_state(
        self,
        device_id: UUID,
        *,
        target: ExternalStateTarget,
        transport: Transport | None = None,
    ) -> CommandAck:
        return await self.dispatch(
            device_id,
            {"name": "query_external_state", "target": target},
            transport=transport,
        )

    async def locate(self, device_id: UUID, *, transport: Transport | None = None) -> CommandAck:
        return await self.dispatch(device_id, {"name": "locate"}, transport=transport)

    async def wifi_locate(
        self,
        device_id: UUID,
        *,
        mode: Literal[0, 1, 2, 3] = 0,
        scan_seconds: int = 3,
        transport: Transport | None = None,
    ) -> CommandAck:
        return await self.dispatch(
            device_id,
            {"name": "wifi_locate", "mode": mode, "scan_seconds": scan_seconds},
            transport=transport,
        )

    async def set_tracking(
        self,
        device_id: UUID,
        *,
        tracking_enabled: bool = True,
        lock_interval_sec: int = 0,
        unlock_interval_sec: int = 60,
        backup_interval_sec: int = 240,
        period_pos_gap_min: int = 60,
        transport: Transport | None = None,
    ) -> CommandAck:
        return await self.dispatch(
            device_id,
            {
                "name": "set_tracking",
                "tracking_enabled": tracking_enabled,
                "lock_interval_sec": lock_interval_sec,
                "unlock_interval_sec": unlock_interval_sec,
                "backup_interval_sec": backup_interval_sec,
                "period_pos_gap_min": period_pos_gap_min,
            },
            transport=transport,
        )

    async def ring(
        self,
        device_id: UUID,
        *,
        times: int = 8,
        transport: Transport | None = None,
    ) -> CommandAck:
        return await self.dispatch(
            device_id,
            {"name": "ring", "times": times},
            transport=transport,
        )

    async def get_status(self, device_id: UUID, *, transport: Transport | None = None) -> CommandAck:
        return await self.dispatch(device_id, {"name": "get_status"}, transport=transport)

    async def get_firmware(
        self,
        device_id: UUID,
        *,
        target: FirmwareTarget = "iot",
        transport: Transport | None = None,
    ) -> CommandAck:
        return await self.dispatch(
            device_id,
            {"name": "get_firmware", "target": target},
            transport=transport,
        )

    async def get_iccid(self, device_id: UUID, *, transport: Transport | None = None) -> CommandAck:
        return await self.dispatch(device_id, {"name": "get_iccid"}, transport=transport)

    async def get_ble_mac(self, device_id: UUID, *, transport: Transport | None = None) -> CommandAck:
        return await self.dispatch(device_id, {"name": "get_ble_mac"}, transport=transport)

    async def set_ble_key(
        self,
        device_id: UUID,
        *,
        key: str,
        transport: Transport | None = None,
    ) -> CommandAck:
        return await self.dispatch(
            device_id,
            {"name": "set_ble_key", "key": key},
            transport=transport,
        )

    async def set_ble_name(
        self,
        device_id: UUID,
        *,
        ble_name: str,
        transport: Transport | None = None,
    ) -> CommandAck:
        return await self.dispatch(
            device_id,
            {"name": "set_ble_name", "ble_name": ble_name},
            transport=transport,
        )

    async def set_audio(
        self,
        device_id: UUID,
        *,
        enable: bool = True,
        volume: int = 10,
        mask: str = "1111111111111",
        transport: Transport | None = None,
    ) -> CommandAck:
        return await self.dispatch(
            device_id,
            {"name": "set_audio", "enable": enable, "volume": volume, "mask": mask},
            transport=transport,
        )

    async def set_heartbeat(
        self,
        device_id: UUID,
        *,
        interval_sec: int = 240,
        transport: Transport | None = None,
    ) -> CommandAck:
        return await self.dispatch(
            device_id,
            {"name": "set_heartbeat", "interval_sec": interval_sec},
            transport=transport,
        )

    async def set_network(
        self,
        device_id: UUID,
        *,
        server_addr: str,
        server_port: int,
        apn_name: str = "",
        apn_user: str = "",
        apn_password: str = "",
        login_name: str = "",
        login_password: str = "",
        transport: Transport | None = None,
    ) -> CommandAck:
        return await self.dispatch(
            device_id,
            {
                "name": "set_network",
                "server_addr": server_addr,
                "server_port": server_port,
                "apn_name": apn_name,
                "apn_user": apn_user,
                "apn_password": apn_password,
                "login_name": login_name,
                "login_password": login_password,
            },
            transport=transport,
        )

    async def set_global(
        self,
        device_id: UUID,
        *,
        unlock_report_enable: bool = False,
        unlock_report_gap_sec: int = 10,
        movement_alarm_enable: bool = True,
        movement_sensitivity: Literal[1, 2, 3] = 2,
        geofence_enable: bool = True,
        geofence_unlock_only: bool = True,
        beacon_scan_enable: bool = False,
        transport: Transport | None = None,
    ) -> CommandAck:
        return await self.dispatch(
            device_id,
            {
                "name": "set_global",
                "unlock_report_enable": unlock_report_enable,
                "unlock_report_gap_sec": unlock_report_gap_sec,
                "movement_alarm_enable": movement_alarm_enable,
                "movement_sensitivity": movement_sensitivity,
                "geofence_enable": geofence_enable,
                "geofence_unlock_only": geofence_unlock_only,
                "beacon_scan_enable": beacon_scan_enable,
            },
            transport=transport,
        )

    async def set_ecu(
        self,
        device_id: UUID,
        *,
        speed_mode: Literal[1, 2, 3] = 1,
        low_speed_kmh: int = 10,
        mid_speed_kmh: int = 15,
        high_speed_kmh: int = 20,
        imperial_units: bool = False,
        cruise_control: bool = False,
        assist_enable: bool = True,
        climb_enable: bool = False,
        lock_motor: bool = False,
        shift_gears: bool = False,
        control_led: bool = False,
        startup_mode: Literal[0, 1, 2] = 0,
        qrcode: str | None = None,
        transport: Transport | None = None,
    ) -> CommandAck:
        return await self.dispatch(
            device_id,
            {
                "name": "set_ecu",
                "speed_mode": speed_mode,
                "low_speed_kmh": low_speed_kmh,
                "mid_speed_kmh": mid_speed_kmh,
                "high_speed_kmh": high_speed_kmh,
                "imperial_units": imperial_units,
                "cruise_control": cruise_control,
                "assist_enable": assist_enable,
                "climb_enable": climb_enable,
                "lock_motor": lock_motor,
                "shift_gears": shift_gears,
                "control_led": control_led,
                "startup_mode": startup_mode,
                "qrcode": qrcode,
            },
            transport=transport,
        )

    async def set_rfid(
        self,
        device_id: UUID,
        *,
        operation: Literal["add_by_id", "add_by_swipe", "delete", "delete_all", "disable"],
        enable_reader: bool = True,
        card_id: str | None = None,
        transport: Transport | None = None,
    ) -> CommandAck:
        return await self.dispatch(
            device_id,
            {
                "name": "set_rfid",
                "operation": operation,
                "enable_reader": enable_reader,
                "card_id": card_id,
            },
            transport=transport,
        )

    async def battery_swap(
        self,
        device_id: UUID,
        *,
        operation: Literal["unlock", "lock"],
        transport: Transport | None = None,
    ) -> CommandAck:
        return await self.dispatch(
            device_id,
            {"name": "battery_swap", "operation": operation},
            transport=transport,
        )

    async def power_off(self, device_id: UUID, *, transport: Transport | None = None) -> CommandAck:
        return await self.dispatch(device_id, {"name": "power_off"}, transport=transport)

    async def reboot(self, device_id: UUID, *, transport: Transport | None = None) -> CommandAck:
        return await self.dispatch(device_id, {"name": "reboot"}, transport=transport)

    async def transparent(
        self,
        device_id: UUID,
        *,
        dst_id: str,
        index: str,
        rw_flag: Literal[0, 1] = 0,
        payload_hex: str = "",
        cmd: str | None = None,
        sub_index: str | None = None,
        transport: Transport | None = None,
    ) -> CommandAck:
        return await self.dispatch(
            device_id,
            {
                "name": "transparent",
                "dst_id": dst_id,
                "index": index,
                "rw_flag": rw_flag,
                "payload_hex": payload_hex,
                "cmd": cmd,
                "sub_index": sub_index,
            },
            transport=transport,
        )

    async def iot_cfg_reset(self, device_id: UUID, *, transport: Transport | None = None) -> CommandAck:
        return await self.dispatch(device_id, {"name": "iot_cfg_reset"}, transport=transport)

    async def move_vehicle(
        self,
        device_id: UUID,
        *,
        enable: bool = True,
        transport: Transport | None = None,
    ) -> CommandAck:
        return await self.dispatch(
            device_id,
            {"name": "move_vehicle", "enable": enable},
            transport=transport,
        )

    async def beacon_validate(
        self,
        device_id: UUID,
        *,
        result: Literal["valid", "invalid_mac", "time_error", "rescan", "stop"] = "valid",
        transport: Transport | None = None,
    ) -> CommandAck:
        return await self.dispatch(
            device_id,
            {"name": "beacon_validate", "result": result},
            transport=transport,
        )

    async def query_beacons(self, device_id: UUID, *, transport: Transport | None = None) -> CommandAck:
        return await self.dispatch(device_id, {"name": "query_beacons"}, transport=transport)

    async def ota_start(
        self,
        device_id: UUID,
        *,
        firmware_image_id: UUID,
        update_type: Literal["iot", "ecu", "ble", "bms", "battery_lock", "cable_lock", "helmet_lock", "hub_lock"] = "iot",
        sub_type: int = 0,
        timeout_sec: int = 300,
        firmware_url: str | None = None,
        checksum: str | None = None,
        transport: Transport | None = None,
    ) -> CommandAck:
        return await self.dispatch(
            device_id,
            {
                "name": "ota_start",
                "firmware_image_id": firmware_image_id,
                "update_type": update_type,
                "sub_type": sub_type,
                "timeout_sec": timeout_sec,
                "firmware_url": firmware_url,
                "checksum": checksum,
            },
            transport=transport,
        )

    async def ota_stop(self, device_id: UUID, *, transport: Transport | None = None) -> CommandAck:
        return await self.dispatch(device_id, {"name": "ota_stop"}, transport=transport)

    async def rfid_admin_card(
        self,
        device_id: UUID,
        *,
        operation: Literal["set", "query", "remove"],
        card_id: str | None = None,
        transport: Transport | None = None,
    ) -> CommandAck:
        return await self.dispatch(
            device_id,
            {"name": "rfid_admin_card", "operation": operation, "card_id": card_id},
            transport=transport,
        )

    async def voice_prompt(
        self,
        device_id: UUID,
        *,
        voice_id: str | int,
        transport: Transport | None = None,
    ) -> CommandAck:
        return await self.dispatch(
            device_id,
            {"name": "voice_prompt", "voice_id": voice_id},
            transport=transport,
        )

    async def query_param(
        self,
        device_id: UUID,
        *,
        parameters: list[str],
        transport: Transport | None = None,
    ) -> CommandAck:
        return await self.dispatch(
            device_id,
            {"name": "query_param", "parameters": parameters},
            transport=transport,
        )

    async def set_param(
        self,
        device_id: UUID,
        *,
        values: dict[str, str],
        transport: Transport | None = None,
    ) -> CommandAck:
        return await self.dispatch(
            device_id,
            {"name": "set_param", "values": values},
            transport=transport,
        )

    async def geofence_acc(
        self,
        device_id: UUID,
        *,
        enable: bool,
        transport: Transport | None = None,
    ) -> CommandAck:
        return await self.dispatch(
            device_id,
            {"name": "geofence_acc", "enable": enable},
            transport=transport,
        )

    async def pause_ride(self, device_id: UUID, *, transport: Transport | None = None) -> CommandAck:
        return await self.dispatch(device_id, {"name": "pause_ride"}, transport=transport)

    async def resume_ride(self, device_id: UUID, *, transport: Transport | None = None) -> CommandAck:
        return await self.dispatch(device_id, {"name": "resume_ride"}, transport=transport)

    async def force_unlock(
        self,
        device_id: UUID,
        *,
        reason: str,
        transport: Transport | None = None,
    ) -> CommandAck:
        return await self.dispatch(
            device_id,
            {"name": "force_unlock", "reason": reason},
            transport=transport,
        )

    async def arm_antitheft(self, device_id: UUID, *, transport: Transport | None = None) -> CommandAck:
        return await self.dispatch(device_id, {"name": "arm_antitheft"}, transport=transport)

    async def fusion_locate(self, device_id: UUID, *, transport: Transport | None = None) -> CommandAck:
        return await self.dispatch(device_id, {"name": "fusion_locate"}, transport=transport)

    async def cabinet_open_slot(
        self,
        device_id: UUID,
        slot: int,
        *,
        open_type: int = 1,
        transport: Transport | None = None,
    ) -> CommandAck:
        """YHZN swap cabinet — requires ``yhzn.swap_cabinet.http_cloud``."""
        return await self.dispatch(
            device_id,
            {"name": "cabinet_open_slot", "slot": slot, "open_type": open_type},
            transport=transport,
        )

    async def cabinet_query_slots(
        self,
        device_id: UUID,
        *,
        realtime: bool = False,
        slot: int | None = None,
        transport: Transport | None = None,
    ) -> CommandAck:
        cmd: dict[str, Any] = {"name": "cabinet_query_slots", "realtime": realtime}
        if slot is not None:
            cmd["slot"] = slot
        return await self.dispatch(device_id, cmd, transport=transport)

    async def cabinet_reboot(
        self, device_id: UUID, *, transport: Transport | None = None
    ) -> CommandAck:
        return await self.dispatch(
            device_id, {"name": "cabinet_reboot"}, transport=transport
        )

    async def cabinet_enable_slot(
        self, device_id: UUID, slot: int, *, transport: Transport | None = None
    ) -> CommandAck:
        return await self.dispatch(
            device_id, {"name": "cabinet_enable_slot", "slot": slot}, transport=transport
        )

    async def cabinet_lock_slot(
        self, device_id: UUID, slot: int, *, transport: Transport | None = None
    ) -> CommandAck:
        return await self.dispatch(
            device_id, {"name": "cabinet_lock_slot", "slot": slot}, transport=transport
        )

    async def cabinet_charge_slot(
        self, device_id: UUID, slot: int, *, transport: Transport | None = None
    ) -> CommandAck:
        return await self.dispatch(
            device_id, {"name": "cabinet_charge_slot", "slot": slot}, transport=transport
        )

    async def cabinet_stop_charge(
        self, device_id: UUID, slot: int, *, transport: Transport | None = None
    ) -> CommandAck:
        return await self.dispatch(
            device_id, {"name": "cabinet_stop_charge", "slot": slot}, transport=transport
        )

    async def cabinet_query_bms(
        self, device_id: UUID, slot: int, *, transport: Transport | None = None
    ) -> CommandAck:
        return await self.dispatch(
            device_id, {"name": "cabinet_query_bms", "slot": slot}, transport=transport
        )

    async def charger_start(
        self, device_id: UUID, port: int, *, transport: Transport | None = None
    ) -> CommandAck:
        """YHZN fast charger — requires ``yhzn.fast_charger.http_cloud``."""
        return await self.dispatch(
            device_id, {"name": "charger_start", "port": port}, transport=transport
        )

    async def charger_stop(
        self, device_id: UUID, port: int, *, transport: Transport | None = None
    ) -> CommandAck:
        return await self.dispatch(
            device_id, {"name": "charger_stop", "port": port}, transport=transport
        )

    async def charger_query_ports(
        self, device_id: UUID, *, transport: Transport | None = None
    ) -> CommandAck:
        return await self.dispatch(
            device_id, {"name": "charger_query_ports"}, transport=transport
        )

    async def charger_reset(
        self, device_id: UUID, *, transport: Transport | None = None
    ) -> CommandAck:
        return await self.dispatch(
            device_id, {"name": "charger_reset"}, transport=transport
        )

    async def set_led(
        self,
        device_id: UUID,
        *,
        head_light: LightState = "on",
        rear_light: LightState = "off",
        transport: Transport | None = None,
    ) -> CommandAck:
        """Omni M131 headlight on/off control only.

        Read :meth:`matrix` before exposing this helper. TBIT does not
        support ``set_led``.
        """
        return await self.dispatch(
            device_id,
            {
                "name": "set_led",
                "head_light": head_light,
                "rear_light": rear_light,
            },
            transport=transport,
        )

    async def schemas(self) -> dict[str, Any]:
        """GET ``/api/v1/canonical/schemas`` — JSON-Schema for every
        canonical command + category mapping. Used by dashboards to
        render dynamic command forms."""
        return await self._client._request("GET", "/api/v1/canonical/schemas")

    async def matrix(
        self,
        *,
        device_id: UUID | None = None,
        adapter_name: str | None = None,
        product_slug: str | None = None,
        include_blocked: bool = False,
    ) -> CommandMatrixResponse:
        """GET ``/api/v1/command-matrix`` — product-scoped command support.

        Canonical schemas are vocabulary only; this matrix is the SSoT for
        whether a command should be shown or attempted.
        """
        params: dict[str, Any] = {
            "device_id": device_id,
            "adapter_name": adapter_name,
            "product_slug": product_slug,
            "include_blocked": include_blocked,
        }
        return await self._client._request(
            "GET",
            "/api/v1/command-matrix",
            params=params,
        )

    @staticmethod
    def supports_command(matrix: list[CommandMatrixEntry] | None, command_name: str) -> bool:
        return any(
            row.get("name") == command_name and row.get("support") in {"supported", "partial"}
            for row in (matrix or [])
        )

    async def get(self, command_id: UUID) -> dict[str, Any]:
        """GET ``/api/v1/commands/{id}`` — single dispatch record."""
        return await self._client._request(
            "GET",
            f"/api/v1/commands/{command_id}",
        )

    async def list(
        self,
        *,
        device_id: UUID | None = None,
        since: str | None = None,
        limit: int | None = None,
    ) -> list[dict[str, Any]]:
        """GET ``/api/v1/commands`` — recent dispatch records.

        Filter by ``device_id`` or ``since`` (ISO-8601). The engine caps
        ``limit`` at 500.
        """
        params: dict[str, Any] = {}
        if device_id is not None:
            params["device_id"] = device_id
        if since is not None:
            params["since"] = since
        if limit is not None:
            params["limit"] = limit
        return await self._client._request(
            "GET", "/api/v1/commands", params=params
        )


__all__ = [
    "CommandsResource",
    "ExternalLockTarget",
    "ExternalStateTarget",
    "FirmwareTarget",
    "LightState",
    "Transport",
]
