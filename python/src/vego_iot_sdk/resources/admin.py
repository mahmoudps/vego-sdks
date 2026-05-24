"""``/admin/*`` — API keys, service operations, scope catalogues.

Webhook subscription CRUD lives on :class:`WebhooksResource`; this
module just re-exposes it under ``client.admin.webhooks`` to mirror
the TypeScript SDK shape.
"""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

from ..types import (
    UUID,
    ApiKey,
    ApiKeyRolePreset,
    ApiKeySummary,
    PermissionGroup,
)
from .webhooks import WebhooksResource

if TYPE_CHECKING:
    from ..client import VegoClient


class _ApiKeysNamespace:
    """``client.admin.api_keys`` — mint, list, revoke API keys."""

    def __init__(self, client: VegoClient) -> None:
        self._client = client

    async def create(self, body: dict[str, Any]) -> ApiKey:
        """POST ``/api/v1/admin/api-keys`` — mint a new API key.

        Either pass ``role`` (a curated preset from :meth:`roles`) for a
        vetted scope bundle, or pass ``scopes`` directly for hand-picked
        permissions. The full ``vego_iot_…`` token is returned ONLY at
        creation time; persist it immediately.
        """
        return await self._client._request(
            "POST", "/api/v1/admin/api-keys", json=body
        )

    async def list(self) -> list[ApiKeySummary]:
        """GET ``/api/v1/admin/api-keys`` — summaries (no tokens)."""
        return await self._client._request("GET", "/api/v1/admin/api-keys")

    async def revoke(self, key_id: UUID) -> ApiKeySummary:
        """DELETE ``/api/v1/admin/api-keys/{id}`` — revoke a key. Cache is
        invalidated immediately; the next request with the revoked key
        returns 401 within milliseconds."""
        return await self._client._request(
            "DELETE", f"/api/v1/admin/api-keys/{key_id}"
        )

    async def scopes(self) -> list[str]:
        """GET ``/api/v1/admin/api-keys/scopes`` — flat catalogue of
        grantable scope strings."""
        return await self._client._request(
            "GET", "/api/v1/admin/api-keys/scopes"
        )

    async def roles(self) -> list[ApiKeyRolePreset]:
        """GET ``/api/v1/admin/api-keys/roles`` — curated role presets."""
        return await self._client._request(
            "GET", "/api/v1/admin/api-keys/roles"
        )

    async def permissions(self) -> list[PermissionGroup]:
        """GET ``/api/v1/admin/api-keys/permissions`` — scopes grouped by
        resource."""
        return await self._client._request(
            "GET", "/api/v1/admin/api-keys/permissions"
        )


class _ServicesNamespace:
    """``client.admin.services`` — runtime ops surface."""

    def __init__(self, client: VegoClient) -> None:
        self._client = client

    async def mqtt_reconnect(self) -> dict[str, Any]:
        """Force the MQTT bridge to drop + reconnect."""
        return await self._client._request(
            "POST", "/api/v1/admin/services/mqtt/reconnect"
        )

    async def plugins_reload(self) -> dict[str, Any]:
        """Re-discover vendor adapters without restarting the container."""
        return await self._client._request(
            "POST", "/api/v1/admin/services/plugins/reload"
        )

    async def cache_clear(self) -> dict[str, Any]:
        """Drop all in-memory caches (API-key cache, schema cache, …)."""
        return await self._client._request(
            "POST", "/api/v1/admin/services/cache/clear"
        )

    async def webhooks_flush(self) -> dict[str, Any]:
        """Flush queued webhook deliveries immediately."""
        return await self._client._request(
            "POST", "/api/v1/admin/services/webhooks/flush"
        )


class AdminResource:
    """``client.admin`` — namespaced admin surface.

    Sub-namespaces:

      * ``client.admin.api_keys`` — :class:`_ApiKeysNamespace`.
      * ``client.admin.webhooks`` — :class:`WebhooksResource`.
      * ``client.admin.services`` — :class:`_ServicesNamespace`.
    """

    def __init__(self, client: VegoClient) -> None:
        self.api_keys = _ApiKeysNamespace(client)
        self.webhooks = WebhooksResource(client)
        self.services = _ServicesNamespace(client)


__all__ = ["AdminResource"]
