"""``/status`` — engine subsystem snapshot."""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

if TYPE_CHECKING:
    from ..client import VegoClient


class StatusResource:
    """Single-shot status dump — adapters, protocols, queue depths."""

    def __init__(self, client: VegoClient) -> None:
        self._client = client

    async def get(self) -> dict[str, Any]:
        """GET ``/api/v1/status`` — adapters + protocols + transport
        listeners + ingest queue depths."""
        return await self._client._request("GET", "/api/v1/status")


__all__ = ["StatusResource"]
