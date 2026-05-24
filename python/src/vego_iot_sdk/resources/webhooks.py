"""``/admin/webhooks/*`` — outbound webhook subscription management."""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

from ..types import UUID, Webhook, WebhookDelivery

if TYPE_CHECKING:
    from ..client import VegoClient


class WebhooksResource:
    """Admin endpoints for managing webhook subscriptions.

    For inbound signature verification, use
    :func:`vego_iot_sdk.verify_webhook_signature` — this resource only
    covers the subscription CRUD surface.
    """

    def __init__(self, client: VegoClient) -> None:
        self._client = client

    async def list(self) -> list[Webhook]:
        """GET ``/api/v1/admin/webhooks`` — every subscription."""
        return await self._client._request("GET", "/api/v1/admin/webhooks")

    async def create(self, body: dict[str, Any]) -> Webhook:
        """POST ``/api/v1/admin/webhooks`` — create a subscription.

        Required: ``name``, ``url``, ``event_filter`` (list of canonical
        event kinds — empty means "all"). Optional: ``secret``,
        ``active``.
        """
        return await self._client._request(
            "POST", "/api/v1/admin/webhooks", json=body
        )

    async def update(self, webhook_id: UUID, patch: dict[str, Any]) -> Webhook:
        """PATCH ``/api/v1/admin/webhooks/{id}``."""
        return await self._client._request(
            "PATCH", f"/api/v1/admin/webhooks/{webhook_id}", json=patch
        )

    async def delete(self, webhook_id: UUID) -> None:
        """DELETE ``/api/v1/admin/webhooks/{id}``."""
        await self._client._request(
            "DELETE", f"/api/v1/admin/webhooks/{webhook_id}"
        )

    async def deliveries(
        self,
        *,
        since: str | None = None,
        webhook_id: UUID | None = None,
        min_attempt: int | None = None,
        limit: int | None = None,
    ) -> list[WebhookDelivery]:
        """GET ``/api/v1/admin/webhooks/deliveries`` — recent delivery
        attempts.

        Pass ``min_attempt=2`` to surface retries only.
        """
        params: dict[str, Any] = {}
        if since is not None:
            params["since"] = since
        if webhook_id is not None:
            params["webhook_id"] = webhook_id
        if min_attempt is not None:
            params["min_attempt"] = min_attempt
        if limit is not None:
            params["limit"] = limit
        return await self._client._request(
            "GET", "/api/v1/admin/webhooks/deliveries", params=params
        )


__all__ = ["WebhooksResource"]
