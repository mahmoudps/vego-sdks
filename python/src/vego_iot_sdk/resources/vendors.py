"""``/vendors/*`` — adapter registry + per-vendor vocabulary."""

from __future__ import annotations

from typing import TYPE_CHECKING

from ..types import VendorAdapter, VendorCatalog

if TYPE_CHECKING:
    from ..client import VegoClient


class VendorsResource:
    """Read-only registry of every adapter shipped with the engine."""

    def __init__(self, client: VegoClient) -> None:
        self._client = client

    async def list(self) -> list[VendorAdapter]:
        """GET ``/api/v1/vendors`` — every loaded adapter."""
        return await self._client._request("GET", "/api/v1/vendors")

    async def catalog(self, name: str) -> VendorCatalog:
        """GET ``/api/v1/vendors/{name}/catalog`` — vendor-specific
        vocabulary (voice IDs, parameter names, alarm codes, …) so
        clients can render typed pickers without hard-coding each
        vendor's vocabulary."""
        return await self._client._request(
            "GET", f"/api/v1/vendors/{name}/catalog"
        )


__all__ = ["VendorsResource"]
