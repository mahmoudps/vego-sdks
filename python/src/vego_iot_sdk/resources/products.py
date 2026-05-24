"""``/products/*`` — product catalogue (read-only)."""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

from ..types import Product

if TYPE_CHECKING:
    from ..client import VegoClient


class ProductsResource:
    """Read-only product catalogue.

    Products are managed via YAML files on the deployment host and
    reloaded by ops — the SDK only exposes read access.
    """

    def __init__(self, client: VegoClient) -> None:
        self._client = client

    async def list(
        self,
        *,
        company: str | None = None,
        status_filter: str | None = None,
    ) -> dict[str, Any]:
        """GET ``/api/v1/products`` — catalogue + summary counts."""
        params: dict[str, Any] = {}
        if company is not None:
            params["company"] = company
        if status_filter is not None:
            params["status_filter"] = status_filter
        return await self._client._request(
            "GET", "/api/v1/products", params=params
        )

    async def get(self, slug: str) -> Product:
        """GET ``/api/v1/products/{slug}``."""
        return await self._client._request("GET", f"/api/v1/products/{slug}")

    async def doc(self, slug: str, filename: str) -> bytes:
        """GET ``/api/v1/products/{slug}/docs/{filename}`` — binary product
        doc payload."""
        return await self._client._request(
            "GET",
            f"/api/v1/products/{slug}/docs/{filename}",
            headers={"Accept": "application/octet-stream"},
            response_type="bytes",
        )

    def doc_url(self, base_url: str, slug: str, filename: str) -> str:
        """Build the public doc URL for a given product / filename.

        The auth token is NOT appended; callers must use a short-lived
        signed URL flow or proxy the request through their own backend.
        """
        return (
            f"{base_url.rstrip('/')}/api/v1/products/{slug}/docs/{filename}"
        )


__all__ = ["ProductsResource"]
