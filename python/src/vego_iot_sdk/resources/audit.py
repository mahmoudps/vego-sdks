"""``/audit`` — admin-wide audit log."""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

if TYPE_CHECKING:
    from ..client import VegoClient


class AuditResource:
    """Admin-scope audit log.

    Operators wanting their own trail should use
    :meth:`MeResource.audit` instead — it scopes by ``actor_id``.
    """

    def __init__(self, client: VegoClient) -> None:
        self._client = client

    async def list(self, *, limit: int | None = None) -> dict[str, Any]:
        """GET ``/api/v1/audit`` — admin audit log.

        Engine caps ``limit`` at 1000 (default 200).
        """
        params: dict[str, Any] = {}
        if limit is not None:
            params["limit"] = limit
        return await self._client._request(
            "GET", "/api/v1/audit", params=params
        )


__all__ = ["AuditResource"]
