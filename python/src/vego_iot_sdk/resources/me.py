"""``/me/*`` — self-service identity, audit, data export, deletion."""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

from ..types import MeOut

if TYPE_CHECKING:
    from ..client import VegoClient


class MeResource:
    """Operator-owned endpoints — every method authenticated, none admin-only."""

    def __init__(self, client: VegoClient) -> None:
        self._client = client

    async def get(self) -> MeOut:
        """GET ``/api/v1/me`` — echo claims + role badge for the profile card."""
        return await self._client._request("GET", "/api/v1/me")

    async def audit(self, *, limit: int | None = None) -> dict[str, Any]:
        """GET ``/api/v1/me/audit`` — audit rows where ``actor_id == me``.

        Capped at 200 rows per page (engine-side hard limit).
        """
        params: dict[str, Any] = {}
        if limit is not None:
            params["limit"] = limit
        return await self._client._request(
            "GET", "/api/v1/me/audit", params=params
        )

    async def data_export(self) -> dict[str, Any]:
        """POST ``/api/v1/me/data-export`` — synchronous JSON dump of the
        operator's audit trail. ``truncated`` is ``True`` when the
        history exceeds 10k rows; follow ``async_tracker`` for the
        async flow."""
        return await self._client._request("POST", "/api/v1/me/data-export")

    async def delete(self, reason: str | None = None) -> dict[str, Any]:
        """POST ``/api/v1/me/delete`` — schedule a 30-day soft delete.

        Does NOT actually drop the row; a future job rewrites the
        operator's email after the grace period.
        """
        body = {"reason": reason} if reason is not None else None
        return await self._client._request(
            "POST", "/api/v1/me/delete", json=body
        )


__all__ = ["MeResource"]
