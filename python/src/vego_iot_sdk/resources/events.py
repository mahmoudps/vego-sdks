"""``/events`` — historical event query."""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

from ..types import UUID, CanonicalEvent

if TYPE_CHECKING:
    from ..client import VegoClient


class EventsResource:
    """Query the events hypertable.

    For real-time streaming, use :meth:`VegoClient.stream` instead — the
    WebSocket surface is push-based and far cheaper than polling
    ``/events`` in a loop.
    """

    def __init__(self, client: VegoClient) -> None:
        self._client = client

    async def query(
        self,
        *,
        device_id: UUID | None = None,
        kind: str | None = None,
        since: str | None = None,
        until: str | None = None,
        limit: int | None = None,
        offset: int | None = None,
    ) -> list[CanonicalEvent]:
        """GET ``/api/v1/events`` — paginated event read.

        ``since`` / ``until`` accept ISO-8601 timestamps. The engine caps
        ``limit`` at 1000 (default 200).
        """
        params: dict[str, Any] = {}
        if device_id is not None:
            params["device_id"] = device_id
        if kind is not None:
            params["kind"] = kind
        if since is not None:
            params["since"] = since
        if until is not None:
            params["until"] = until
        if limit is not None:
            params["limit"] = limit
        if offset is not None:
            params["offset"] = offset
        return await self._client._request(
            "GET", "/api/v1/events", params=params
        )


__all__ = ["EventsResource"]
