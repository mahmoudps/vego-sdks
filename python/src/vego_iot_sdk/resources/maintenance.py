"""``/maintenance/*`` — operator-owned maintenance task ledger."""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

from ..types import UUID, MaintenanceTask

if TYPE_CHECKING:
    from ..client import VegoClient


class MaintenanceResource:
    """Open, update, close maintenance tasks tied to a device.

    Older deployments may still 404 — handle the exception if you need
    graceful degradation across mixed-version fleets.
    """

    def __init__(self, client: VegoClient) -> None:
        self._client = client

    async def list(self) -> list[MaintenanceTask]:
        """GET ``/api/v1/maintenance`` — every task on the tenant.

        Filter client-side; the endpoint does not yet accept query
        parameters.
        """
        resp = await self._client._request("GET", "/api/v1/maintenance")
        if isinstance(resp, dict) and "data" in resp:
            return list(resp["data"])
        return resp  # type: ignore[return-value]

    async def create(self, body: dict[str, Any]) -> MaintenanceTask:
        """POST ``/api/v1/maintenance`` — open a new task."""
        return await self._client._request(
            "POST", "/api/v1/maintenance", json=body
        )

    async def update(self, task_id: UUID, patch: dict[str, Any]) -> MaintenanceTask:
        """PATCH ``/api/v1/maintenance/{id}`` — update status / reason /
        notes."""
        return await self._client._request(
            "PATCH", f"/api/v1/maintenance/{task_id}", json=patch
        )

    async def close(self, task_id: UUID) -> MaintenanceTask:
        """POST ``/api/v1/maintenance/{id}/close`` — idempotent."""
        return await self._client._request(
            "POST", f"/api/v1/maintenance/{task_id}/close"
        )


__all__ = ["MaintenanceResource"]
