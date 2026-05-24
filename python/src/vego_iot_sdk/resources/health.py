"""``/healthz`` + ``/readyz`` — liveness + readiness probes."""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

if TYPE_CHECKING:
    from ..client import VegoClient


class HealthResource:
    """Trivial probes used by load balancers and orchestrators."""

    def __init__(self, client: VegoClient) -> None:
        self._client = client

    async def healthz(self) -> dict[str, Any]:
        """GET ``/api/v1/healthz`` — returns ``{"status": "ok"}`` while the
        engine is alive."""
        return await self._client._request("GET", "/api/v1/healthz")

    async def readyz(self) -> dict[str, Any]:
        """GET ``/api/v1/readyz`` — ``status`` is ``"ready"`` only when the
        engine can serve user traffic (DB up, MQTT broker reachable, …);
        ``"degraded"`` otherwise."""
        return await self._client._request("GET", "/api/v1/readyz")


__all__ = ["HealthResource"]
