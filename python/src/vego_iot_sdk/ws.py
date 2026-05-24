"""WebSocket client — async iterator with auto-reconnect.

Exposes :class:`EventStream`, an ``async`` iterable that yields canonical
events forever (or until you call :meth:`EventStream.close`). The
underlying socket auto-reconnects with jittered exponential backoff,
replaying the subscription filter on every reconnect.

Typical use:

    async with client.stream(kinds=["location", "alarm"]) as stream:
        async for ev in stream:
            handle(ev)
"""

from __future__ import annotations

import asyncio
import contextlib
import json
import logging
import random
from collections.abc import Callable, Iterable
from typing import Any
from urllib.parse import urlencode, urlparse, urlunparse

import websockets

from .types import CanonicalEvent, EventKind

logger = logging.getLogger("vego.sdk.ws")


def _build_ws_url(
    base_url: str,
    *,
    kinds: Iterable[EventKind] | None,
) -> str:
    """Convert ``https://host`` to ``wss://host/ws``.

    The engine intentionally rejects token query parameters on WebSocket
    handshakes. Programmatic SDK clients authenticate with the
    ``Authorization: Bearer`` header instead.
    """
    cleaned = base_url.rstrip("/")
    parsed = urlparse(cleaned)
    scheme = "wss" if parsed.scheme in ("https", "wss") else "ws"
    path = parsed.path.rstrip("/") + "/ws" if parsed.path else "/ws"
    qs: dict[str, str] = {}
    kinds_list = list(kinds or [])
    if len(kinds_list) == 1:
        qs["subscribe"] = kinds_list[0]
    return urlunparse((scheme, parsed.netloc, path, "", urlencode(qs), ""))


class EventStream:
    """Async-iterable stream of canonical events.

    Created by :meth:`VegoClient.stream`. Reconnects with exponential
    backoff if the socket drops; raises :class:`RuntimeError` only if
    ``max_attempts`` is exhausted.

    Usage::

        async for ev in client.stream(kinds=["location"]):
            handle(ev)

        # or
        stream = client.stream()
        try:
            async for ev in stream:
                ...
        finally:
            await stream.close()
    """

    def __init__(
        self,
        base_url: str,
        token: str,
        *,
        kinds: Iterable[EventKind] | None = None,
        device_id: str | None = None,
        max_attempts: int | None = None,
        backoff_ms: float = 1_000.0,
        cap_ms: float = 30_000.0,
        on_connect: Callable[[], Any] | None = None,
        on_disconnect: Callable[[str], Any] | None = None,
    ) -> None:
        self._url = _build_ws_url(base_url, kinds=kinds)
        self._token = token
        self._kinds = set(kinds or [])
        self._device_id = device_id
        self._max_attempts = max_attempts
        self._backoff_ms = backoff_ms
        self._cap_ms = cap_ms
        self._on_connect = on_connect
        self._on_disconnect = on_disconnect
        self._closed = False
        self._ws: Any = None

    async def __aenter__(self) -> EventStream:
        return self

    async def __aexit__(self, *_: Any) -> None:
        await self.close()

    def __aiter__(self) -> EventStream:
        return self

    async def __anext__(self) -> CanonicalEvent:
        attempt = 0
        while not self._closed:
            if self._ws is None:
                attempt += 1
                if self._max_attempts is not None and attempt > self._max_attempts:
                    raise StopAsyncIteration
                try:
                    self._ws = await self._connect()
                    attempt = 0
                    if self._on_connect is not None:
                        try:
                            res = self._on_connect()
                            if asyncio.iscoroutine(res):
                                await res
                        except Exception:
                            logger.exception("on_connect handler raised")
                except Exception as err:
                    if self._on_disconnect is not None:
                        try:
                            res = self._on_disconnect(str(err))
                            if asyncio.iscoroutine(res):
                                await res
                        except Exception:
                            logger.exception("on_disconnect handler raised")
                    delay = min(
                        self._cap_ms,
                        self._backoff_ms * (2 ** (attempt - 1)),
                    ) / 1000.0
                    # Full-jitter: pick a value uniformly in [0, delay].
                    await asyncio.sleep(random.random() * delay)
                    continue

            try:
                raw = await self._ws.recv()
            except Exception as err:
                with contextlib.suppress(Exception):
                    await self._ws.close()
                self._ws = None
                if self._on_disconnect is not None:
                    try:
                        res = self._on_disconnect(str(err))
                        if asyncio.iscoroutine(res):
                            await res
                    except Exception:
                        logger.exception("on_disconnect handler raised")
                if self._closed:
                    raise StopAsyncIteration from None
                continue

            try:
                if isinstance(raw, (bytes, bytearray)):
                    raw = raw.decode("utf-8")
                payload = json.loads(raw)
                if self._matches_filter(payload):
                    return payload
            except (ValueError, UnicodeDecodeError):
                # Malformed frame — drop silently and keep listening.
                continue

        raise StopAsyncIteration

    @property
    def connected(self) -> bool:
        ws = self._ws
        if ws is None:
            return False
        # websockets ≥10 exposes ``open``; older versions ``closed`` only.
        opened = getattr(ws, "open", None)
        if opened is not None:
            return bool(opened)
        closed = getattr(ws, "closed", True)
        return not closed

    async def close(self) -> None:
        """Close the stream and release the underlying socket."""
        self._closed = True
        ws = self._ws
        self._ws = None
        if ws is not None:
            with contextlib.suppress(Exception):
                await ws.close()

    async def _connect(self) -> Any:
        headers = {"Authorization": f"Bearer {self._token}"}
        try:
            return await websockets.connect(self._url, additional_headers=headers)
        except TypeError as err:
            if "additional_headers" not in str(err):
                raise
            return await websockets.connect(self._url, extra_headers=headers)

    def _matches_filter(self, payload: Any) -> bool:
        if not isinstance(payload, dict):
            return False
        if self._kinds and payload.get("kind") not in self._kinds:
            return False
        return not (self._device_id and payload.get("device_id") != self._device_id)


__all__ = ["EventStream"]
