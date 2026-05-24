"""``/simulators/*`` — spawn / stop test devices."""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

from ..types import SimRun

if TYPE_CHECKING:
    from ..client import VegoClient


class SimulatorsResource:
    """Operator-facing test-device controller."""

    def __init__(self, client: VegoClient) -> None:
        self._client = client

    async def list(self) -> list[SimRun]:
        """GET ``/api/v1/simulators`` — every running test device."""
        return await self._client._request("GET", "/api/v1/simulators")

    async def spawn(self, request: dict[str, Any]) -> SimRun:
        """POST ``/api/v1/simulators/spawn`` — start a new batch.

        Required keys: ``vendor``, ``transport``, ``kind``, ``count``.
        Optional: ``bbox``, ``scenario``, ``engine_host``, ``tcp_port``,
        ``mqtt_port``.
        """
        return await self._client._request(
            "POST", "/api/v1/simulators/spawn", json=request
        )

    async def stop(self, sim_id: str) -> SimRun:
        """DELETE ``/api/v1/simulators/{id}`` — terminate a batch."""
        return await self._client._request(
            "DELETE", f"/api/v1/simulators/{sim_id}"
        )


__all__ = ["SimulatorsResource"]
