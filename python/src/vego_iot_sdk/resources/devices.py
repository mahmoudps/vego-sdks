"""``/devices/*`` — fleet inventory + per-device metadata."""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

from ..types import Device, DeviceSession, UUID

if TYPE_CHECKING:
    from ..client import VegoClient


class DevicesResource:
    """Read + write access to the device registry."""

    def __init__(self, client: "VegoClient") -> None:
        self._client = client

    async def list(
        self,
        *,
        vendor: str | None = None,
        device_kind: str | None = None,
        imei: str | None = None,
        offset: int | None = None,
        limit: int | None = None,
    ) -> list[Device]:
        """GET ``/api/v1/devices``.

        Accepts any combination of ``vendor``, ``device_kind``, ``imei``,
        ``offset`` and ``limit``. The engine caps ``limit`` at 500.
        """
        params: dict[str, Any] = {}
        if vendor is not None:
            params["vendor"] = vendor
        if device_kind is not None:
            params["device_kind"] = device_kind
        if imei is not None:
            params["imei"] = imei
        if offset is not None:
            params["offset"] = offset
        if limit is not None:
            params["limit"] = limit
        return await self._client._request(
            "GET",
            "/api/v1/devices",
            params=params,
        )

    async def get(self, device_id: UUID) -> Device:
        """GET ``/api/v1/devices/{id}``."""
        return await self._client._request(
            "GET",
            f"/api/v1/devices/{device_id}",
        )

    async def update(self, device_id: UUID, patch: dict[str, Any]) -> Device:
        """PATCH ``/api/v1/devices/{id}`` — partial update.

        Mutable fields: ``label``, ``target_mode``, ``tags``. Unknown
        keys are rejected with 422 by the engine.
        """
        return await self._client._request(
            "PATCH",
            f"/api/v1/devices/{device_id}",
            json=patch,
        )

    async def delete(self, device_id: UUID) -> None:
        """DELETE ``/api/v1/devices/{id}`` — soft delete. Preserves event
        history. Admin scope only."""
        await self._client._request(
            "DELETE",
            f"/api/v1/devices/{device_id}",
        )

    async def sessions(self, device_id: UUID) -> list[DeviceSession]:
        """GET ``/api/v1/devices/{id}/sessions`` — recent TCP / MQTT / BLE
        handshakes for the device."""
        return await self._client._request(
            "GET",
            f"/api/v1/devices/{device_id}/sessions",
        )

    async def tags(self, device_id: UUID, tags: dict[str, Any]) -> Device:
        """Convenience wrapper that PATCHes only the ``tags`` bag."""
        return await self.update(device_id, {"tags": tags})


__all__ = ["DevicesResource"]
