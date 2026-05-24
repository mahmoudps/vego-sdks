"""``/devices/*`` — fleet inventory + per-device metadata."""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

from ..types import UUID, Device, DeviceCreate, DeviceSession, DeviceSummary, DeviceTwin

if TYPE_CHECKING:
    from ..client import VegoClient


class DevicesResource:
    """Read + write access to the device registry."""

    def __init__(self, client: VegoClient) -> None:
        self._client = client

    async def list(
        self,
        *,
        q: str | None = None,
        status: str | None = None,
        vendor: str | None = None,
        device_kind: str | None = None,
        imei: str | None = None,
        target_mode: str | None = None,
        lifecycle: str | None = None,
        tag: str | None = None,
        sort: str | None = None,
        cursor: str | None = None,
        offset: int | None = None,
        limit: int | None = None,
    ) -> list[Device]:
        """GET ``/api/v1/devices``.

        Accepts fleet registry filters. The engine caps ``limit`` at 500
        and returns cursor metadata as HTTP headers.
        """
        params: dict[str, Any] = {
            "q": q or imei,
            "status": status,
            "vendor": vendor,
            "device_kind": device_kind,
            "target_mode": target_mode,
            "lifecycle": lifecycle,
            "tag": tag,
            "sort": sort,
            "cursor": cursor if cursor is not None else str(offset) if offset is not None else None,
            "limit": limit,
        }
        return await self._client._request(
            "GET",
            "/api/v1/devices",
            params=params,
        )

    async def summary(self) -> DeviceSummary:
        """GET ``/api/v1/devices/summary`` — fleet KPI roll-up."""
        return await self._client._request("GET", "/api/v1/devices/summary")

    async def create(self, body: DeviceCreate) -> Device:
        """POST ``/api/v1/devices`` — register an expected device row."""
        return await self._client._request(
            "POST",
            "/api/v1/devices",
            json=body,
        )

    async def get(self, device_id: UUID) -> Device:
        """GET ``/api/v1/devices/{id}``."""
        return await self._client._request(
            "GET",
            f"/api/v1/devices/{device_id}",
        )

    async def twin(self, device_id: UUID) -> DeviceTwin:
        """GET ``/api/v1/devices/{id}/twin``."""
        return await self._client._request(
            "GET",
            f"/api/v1/devices/{device_id}/twin",
        )

    async def patch_twin_desired(
        self,
        device_id: UUID,
        patch: dict[str, Any],
        *,
        if_match: str,
    ) -> DeviceTwin:
        """PATCH ``/api/v1/devices/{id}/twin/desired``.

        ``if_match`` must be the ETag from the latest Twin/Device GET.
        This writes desired state only; wait for
        ``device_twin.reported.patch`` before treating hardware state as
        physically confirmed.
        """
        return await self._client._request(
            "PATCH",
            f"/api/v1/devices/{device_id}/twin/desired",
            json={"patch": patch},
            headers={"If-Match": if_match},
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
