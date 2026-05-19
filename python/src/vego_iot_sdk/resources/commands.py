"""``/commands/*`` — canonical command dispatch + schema introspection."""

from __future__ import annotations

import uuid
from typing import TYPE_CHECKING, Any, Literal

from ..types import UUID, CommandAck

if TYPE_CHECKING:
    from ..client import VegoClient


Transport = Literal["tcp", "tcp_binary", "mqtt", "ble"]
LightState = Literal["off", "on", "flash"]
ExternalLockTarget = Literal["battery", "cable", "helmet", "hub"]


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
            body["transport"] = transport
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

    async def set_led(
        self,
        device_id: UUID,
        *,
        head_light: LightState = "on",
        rear_light: LightState = "off",
        transport: Transport | None = None,
    ) -> CommandAck:
        """M131/Omni light control.

        Use ``set_param`` only for TBIT parameter-bag writes.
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


__all__ = ["CommandsResource", "ExternalLockTarget", "LightState", "Transport"]
