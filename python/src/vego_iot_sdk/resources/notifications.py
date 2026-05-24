"""``/notifications/*`` — unified inbox surface.

The feed is synthesised from alarm + smart-insight events. Two ack
surfaces coexist:

  * legacy: ``/notifications/{id}/ack`` — writes an audit row (transient).
  * persistent: ``/notifications/persistent-ack`` + ``my-acks`` +
    ``unacked`` — survives page reloads.
"""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

from ..types import NotificationKind

if TYPE_CHECKING:
    from ..client import VegoClient


class NotificationsResource:
    """Alarm + insight feed with both legacy and persistent ack flows."""

    def __init__(self, client: VegoClient) -> None:
        self._client = client

    async def list(
        self,
        *,
        kind: NotificationKind | None = None,
        since: str | None = None,
        unread_only: bool | None = None,
        limit: int | None = None,
    ) -> dict[str, Any]:
        """GET ``/api/v1/notifications`` — merged feed, ``occurred_at`` desc."""
        params: dict[str, Any] = {}
        if kind is not None:
            params["kind"] = kind
        if since is not None:
            params["since"] = since
        if unread_only is not None:
            params["unread_only"] = unread_only
        if limit is not None:
            params["limit"] = limit
        return await self._client._request(
            "GET", "/api/v1/notifications", params=params
        )

    async def ack(self, notification_id: str) -> dict[str, Any]:
        """POST ``/api/v1/notifications/{id}/ack`` — legacy ack via audit row.
        Prefer :meth:`persistent_ack` for new code."""
        return await self._client._request(
            "POST", f"/api/v1/notifications/{notification_id}/ack"
        )

    async def persistent_ack(self, body: dict[str, Any]) -> dict[str, Any]:
        """POST ``/api/v1/notifications/persistent-ack`` — durable ack that
        survives page reloads. Idempotent."""
        return await self._client._request(
            "POST", "/api/v1/notifications/persistent-ack", json=body
        )

    async def dismiss(self, event_id: str) -> dict[str, Any]:
        """POST ``/api/v1/notifications/{event_id}/dismiss`` — stronger than
        ack: "I've seen this AND don't want to see it again"."""
        return await self._client._request(
            "POST", f"/api/v1/notifications/{event_id}/dismiss"
        )

    async def my_acks(
        self,
        *,
        since: str | None = None,
        limit: int | None = None,
    ) -> dict[str, Any]:
        """GET ``/api/v1/notifications/my-acks`` — operator's own ack history."""
        params: dict[str, Any] = {}
        if since is not None:
            params["since"] = since
        if limit is not None:
            params["limit"] = limit
        return await self._client._request(
            "GET", "/api/v1/notifications/my-acks", params=params
        )

    async def unacked(
        self,
        *,
        kind: NotificationKind | None = None,
        since: str | None = None,
        limit: int | None = None,
    ) -> dict[str, Any]:
        """GET ``/api/v1/notifications/unacked`` — feed minus the operator's
        persistent-ack set."""
        params: dict[str, Any] = {}
        if kind is not None:
            params["kind"] = kind
        if since is not None:
            params["since"] = since
        if limit is not None:
            params["limit"] = limit
        return await self._client._request(
            "GET", "/api/v1/notifications/unacked", params=params
        )


__all__ = ["NotificationsResource"]
