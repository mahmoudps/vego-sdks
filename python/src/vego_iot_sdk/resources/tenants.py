"""``/tenants/*`` — admin tenant management."""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

from ..types import Tenant

if TYPE_CHECKING:
    from ..client import VegoClient


class TenantsResource:
    """List + adjust tenant quotas.

    The engine ships in single-tenant mode out of the box; :meth:`list`
    returns one row in that case (the default tenant).
    """

    def __init__(self, client: VegoClient) -> None:
        self._client = client

    async def list(self) -> list[Tenant]:
        """GET ``/api/v1/tenants`` — every tenant the caller can see."""
        resp = await self._client._request("GET", "/api/v1/tenants")
        if isinstance(resp, dict) and "data" in resp:
            return list(resp["data"])
        return resp  # type: ignore[return-value]

    async def get(self, slug: str) -> Tenant:
        """GET ``/api/v1/tenants/{slug}``."""
        return await self._client._request("GET", f"/api/v1/tenants/{slug}")

    async def patch(self, slug: str, body: dict[str, Any]) -> Tenant:
        """PATCH ``/api/v1/tenants/{slug}`` — adjust ``quota`` keys."""
        return await self._client._request(
            "PATCH", f"/api/v1/tenants/{slug}", json=body
        )


__all__ = ["TenantsResource"]
