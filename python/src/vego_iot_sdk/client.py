"""REST + WebSocket client.

The :class:`VegoClient` exposes every documented ``/api/v1/*`` endpoint
behind typed resource modules. Built on :mod:`httpx` for HTTP and
:mod:`websockets` for the live event stream — both async-native.

Quick start::

    async with VegoClient(base_url=..., api_key="vego_iot_...") as client:
        devices = await client.devices.list(vendor="tbit")
        async for ev in client.stream(kinds=["location"]):
            handle(ev)
"""

from __future__ import annotations

import asyncio
from collections.abc import Awaitable, Callable, Iterable
from types import TracebackType
from typing import Any

import httpx

from .errors import VegoError, from_response
from .resources.admin import AdminResource
from .resources.audit import AuditResource
from .resources.auth import AuthResource
from .resources.commands import CommandsResource
from .resources.devices import DevicesResource
from .resources.events import EventsResource
from .resources.geofences import GeofencesResource
from .resources.health import HealthResource
from .resources.maintenance import MaintenanceResource
from .resources.me import MeResource
from .resources.notifications import NotificationsResource
from .resources.operators import OperatorsResource
from .resources.ota import OtaResource
from .resources.ota_campaigns import OtaCampaignsResource
from .resources.products import ProductsResource
from .resources.reports import ReportsResource
from .resources.simulators import SimulatorsResource
from .resources.status import StatusResource
from .resources.tenants import TenantsResource
from .resources.vendors import VendorsResource
from .resources.webhooks import WebhooksResource
from .types import EventKind
from .ws import EventStream

ResponseHook = Callable[[dict[str, Any], httpx.Response], Awaitable[None] | None]


class VegoClient:
    """Async REST + WebSocket client for the Vego IoT platform.

    Parameters
    ----------
    base_url:
        Base URL of the engine — typically ``https://app.iot.vego.sa``.
    token:
        Pre-authenticated JWT bearer token. Skip :meth:`AuthResource.login`
        when this is supplied.
    api_key:
        Long-lived API key (``vego_iot_…`` string). Mutually exclusive
        with ``token`` — the SDK rejects both being set.
    timeout:
        Per-request timeout in seconds. Default 15.
    httpx_client:
        Pre-configured :class:`httpx.AsyncClient` (advanced; for
        connection pooling across SDK instances). When supplied, the
        SDK does NOT close it on ``aclose()`` — ownership stays with
        the caller.
    on_response:
        Optional callback invoked with ``({"method", "url"}, response)``
        after every HTTP call. Useful for tracing and metrics.

    Lifecycle
    ---------
    The client owns an internal :class:`httpx.AsyncClient` that must be
    closed when you're done. Either use the client as an
    ``async with`` context manager (recommended) or call
    :meth:`aclose` explicitly.
    """

    def __init__(
        self,
        *,
        base_url: str,
        token: str | None = None,
        api_key: str | None = None,
        timeout: float = 15.0,
        httpx_client: httpx.AsyncClient | None = None,
        on_response: ResponseHook | None = None,
    ) -> None:
        if not base_url:
            raise ValueError("VegoClient: base_url is required")
        if token and api_key:
            raise ValueError(
                "VegoClient: pass either `token` (JWT) or `api_key`, not both"
            )

        self.base_url = base_url.rstrip("/")
        self._token: str | None = token or api_key
        self._timeout = timeout
        self._on_response = on_response
        self._owns_client = httpx_client is None
        self._http: httpx.AsyncClient | None = httpx_client
        self._closed = False

        # Resource handles — created eagerly because instantiation is cheap.
        self.auth = AuthResource(self)
        self.devices = DevicesResource(self)
        self.commands = CommandsResource(self)
        self.events = EventsResource(self)
        self.vendors = VendorsResource(self)
        self.health = HealthResource(self)
        self.status = StatusResource(self)
        self.ota = OtaResource(self)
        self.ota_campaigns = OtaCampaignsResource(self)
        self.simulators = SimulatorsResource(self)
        self.me = MeResource(self)
        self.audit = AuditResource(self)
        self.notifications = NotificationsResource(self)
        self.operators = OperatorsResource(self)
        self.tenants = TenantsResource(self)
        self.products = ProductsResource(self)
        self.reports = ReportsResource(self)
        self.maintenance = MaintenanceResource(self)
        self.geofences = GeofencesResource(self)
        self.webhooks = WebhooksResource(self)
        self.admin = AdminResource(self)

    # ---- lifecycle ----------------------------------------------------

    async def __aenter__(self) -> VegoClient:
        return self

    async def __aexit__(
        self,
        exc_type: type[BaseException] | None,
        exc: BaseException | None,
        tb: TracebackType | None,
    ) -> None:
        await self.aclose()

    async def aclose(self) -> None:
        """Close the underlying HTTP pool. Safe to call more than once."""
        if self._closed:
            return
        self._closed = True
        if self._owns_client and self._http is not None:
            await self._http.aclose()
            self._http = None

    # ---- auth ---------------------------------------------------------

    @property
    def token(self) -> str | None:
        """Currently-set credential (JWT or API key), if any."""
        return self._token

    def set_token(self, token: str | None) -> None:
        """Replace the cached credential. Pass ``None`` to clear."""
        self._token = token

    # ---- low-level transport -----------------------------------------

    def _get_client(self) -> httpx.AsyncClient:
        if self._http is None:
            if self._closed:
                raise RuntimeError("VegoClient is closed")
            self._http = httpx.AsyncClient(timeout=self._timeout)
            self._owns_client = True
        return self._http

    async def _request(
        self,
        method: str,
        path: str,
        *,
        params: dict[str, Any] | None = None,
        json: Any = None,
        data: dict[str, Any] | None = None,
        files: dict[str, Any] | None = None,
        headers: dict[str, str] | None = None,
        response_type: str = "auto",
    ) -> Any:
        """Single low-level request helper used by every resource.

        Resources call this; user code typically uses the typed
        resource methods, but :meth:`request` is exposed as a stable
        escape hatch for not-yet-wrapped endpoints.
        """
        url = self.base_url + path
        merged_headers: dict[str, str] = {"Accept": "application/json"}
        if headers:
            merged_headers.update(headers)
        if self._token:
            merged_headers["Authorization"] = f"Bearer {self._token}"

        # Drop None query params so they don't serialise as "key=None".
        clean_params: dict[str, Any] | None = None
        if params:
            clean_params = {k: v for k, v in params.items() if v is not None}
            if not clean_params:
                clean_params = None

        client = self._get_client()
        response = await client.request(
            method,
            url,
            params=clean_params,
            json=json,
            data=data,
            files=files,
            headers=merged_headers,
        )

        if self._on_response is not None:
            try:
                result = self._on_response({"method": method, "url": url}, response)
                if asyncio.iscoroutine(result):
                    await result
            except Exception:
                # Don't let observability hooks break the SDK path.
                pass

        if response.status_code == 204:
            return None

        # Binary-first endpoints (CSV, doc downloads).
        if response_type == "bytes":
            if not response.is_success:
                self._raise_for_status(response)
            return response.content

        body: Any
        content_type = response.headers.get("content-type", "")
        if "json" in content_type:
            try:
                body = response.json()
            except ValueError:
                body = response.text
        else:
            body = response.text

        if not response.is_success:
            detail = _error_detail(body, response.reason_phrase or "request failed")
            raise from_response(response.status_code, detail, body)

        return body

    def _raise_for_status(self, response: httpx.Response) -> None:
        """Convert an httpx ``Response`` failure into a :class:`VegoError`."""
        body: Any
        try:
            body = response.json()
        except ValueError:
            body = response.text
        detail = _error_detail(body, response.reason_phrase or "request failed")
        raise from_response(response.status_code, detail, body)

    async def request(
        self,
        method: str,
        path: str,
        *,
        params: dict[str, Any] | None = None,
        json: Any = None,
        headers: dict[str, str] | None = None,
    ) -> Any:
        """Public escape hatch for unwrapped endpoints.

        Identical signature to :meth:`_request` but ignores the binary /
        multipart paths — those rarely show up at user-code level.
        """
        return await self._request(
            method,
            path,
            params=params,
            json=json,
            headers=headers,
        )

    # ---- WebSocket stream --------------------------------------------

    def stream(
        self,
        *,
        kinds: Iterable[EventKind] | None = None,
        device_id: str | None = None,
        max_attempts: int | None = None,
        backoff_ms: float = 1_000.0,
        cap_ms: float = 30_000.0,
        on_connect: Callable[[], Any] | None = None,
        on_disconnect: Callable[[str], Any] | None = None,
    ) -> EventStream:
        """Open a long-lived event stream over the engine's WS endpoint.

        Returns an async iterable that yields canonical events forever
        (or until you call :meth:`EventStream.close`). The underlying
        socket auto-reconnects with exponential backoff if it drops.
        """
        if not self._token:
            raise VegoError(
                0, "VegoClient.stream: not authenticated — call auth.login first"
            )
        return EventStream(
            self.base_url,
            self._token,
            kinds=kinds,
            device_id=device_id,
            max_attempts=max_attempts,
            backoff_ms=backoff_ms,
            cap_ms=cap_ms,
            on_connect=on_connect,
            on_disconnect=on_disconnect,
        )

    def twin_stream(
        self,
        *,
        device_id: str | None = None,
        max_attempts: int | None = None,
        backoff_ms: float = 1_000.0,
        cap_ms: float = 30_000.0,
        on_connect: Callable[[], Any] | None = None,
        on_disconnect: Callable[[str], Any] | None = None,
    ) -> EventStream:
        """Stream Device Twin reported-state patches.

        This yields ``device_twin.reported.patch`` frames, the same
        current projection returned by ``devices.twin(...)``. Prefer it
        over reducing raw telemetry events in integration code.
        """
        return self.stream(
            kinds=["device_twin.reported.patch"],
            device_id=device_id,
            max_attempts=max_attempts,
            backoff_ms=backoff_ms,
            cap_ms=cap_ms,
            on_connect=on_connect,
            on_disconnect=on_disconnect,
        )


__all__ = ["ResponseHook", "VegoClient"]


def _error_detail(body: Any, fallback: str) -> str:
    if not isinstance(body, dict):
        return fallback
    detail = body.get("detail")
    if isinstance(detail, str):
        return detail
    if isinstance(detail, dict):
        for key in ("message", "error"):
            value = detail.get(key)
            if isinstance(value, str):
                return value
    for key in ("message", "error"):
        value = body.get(key)
        if isinstance(value, str):
            return value
    return fallback
