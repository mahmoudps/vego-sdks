"""``/geofences/*`` — operator-managed geofence catalogue.

The ``polygon`` field is a GeoJSON ``Polygon`` (or ``MultiPolygon``)
verbatim — the engine validates it on write. The SDK treats it as
``dict`` to avoid pinning a GeoJSON library.
"""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

from ..types import UUID, Geofence

if TYPE_CHECKING:
    from ..client import VegoClient


class GeofencesResource:
    """CRUD for tenant-scoped geofences."""

    def __init__(self, client: VegoClient) -> None:
        self._client = client

    async def list(self) -> list[Geofence]:
        """GET ``/api/v1/geofences`` — every fence on the tenant."""
        resp = await self._client._request("GET", "/api/v1/geofences")
        if isinstance(resp, dict) and "data" in resp:
            return list(resp["data"])
        return resp  # type: ignore[return-value]

    async def get(self, fence_id: UUID) -> Geofence:
        """GET ``/api/v1/geofences/{id}`` — one saved geofence."""
        return await self._client._request("GET", f"/api/v1/geofences/{fence_id}")

    async def status(self) -> list[dict[str, Any]]:
        """GET ``/api/v1/geofences/status`` — live device/zone state.

        Rows are computed from the latest device coordinates and include
        boundary distance, inside/outside state, and device/fence labels.
        """
        return await self._client._request("GET", "/api/v1/geofences/status")

    async def status_for(self, fence_id: UUID) -> list[dict[str, Any]]:
        """GET ``/api/v1/geofences/{id}/status`` — current zone status for one geofence."""
        return await self._client._request(
            "GET", f"/api/v1/geofences/{fence_id}/status"
        )

    async def simulate(
        self,
        fence_id: UUID,
        body: dict[str, Any],
    ) -> dict[str, Any]:
        """POST ``/api/v1/geofences/{id}/simulate`` — dry-run a point or
        device against saved rules without dispatching actions."""
        return await self._client._request(
            "POST", f"/api/v1/geofences/{fence_id}/simulate", json=body
        )

    async def create(self, body: dict[str, Any]) -> Geofence:
        """POST ``/api/v1/geofences`` — create a fence.

        ``polygon`` must be valid GeoJSON; the engine rejects degenerate
        shapes with 422.
        """
        return await self._client._request(
            "POST", "/api/v1/geofences", json=body
        )

    async def update(
        self,
        fence_id: UUID,
        body: dict[str, Any],
        *,
        if_match: str | None = None,
    ) -> Geofence:
        """PATCH ``/api/v1/geofences/{id}`` — full replace (engine's PATCH
        semantics accept the full input shape)."""
        headers = {"If-Match": if_match} if if_match is not None else None
        return await self._client._request(
            "PATCH", f"/api/v1/geofences/{fence_id}", json=body, headers=headers
        )

    async def delete(
        self,
        fence_id: UUID,
        *,
        if_match: str | None = None,
    ) -> dict[str, Any]:
        """DELETE ``/api/v1/geofences/{id}`` — hard delete. Associated
        alarms retain their event history but lose the fence reference.
        """
        headers = {"If-Match": if_match} if if_match is not None else None
        return await self._client._request(
            "DELETE", f"/api/v1/geofences/{fence_id}", headers=headers
        )


__all__ = ["GeofencesResource"]
