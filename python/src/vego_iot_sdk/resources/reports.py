"""``/reports/*`` — fleet / commercial reports."""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

from ..types import Report

if TYPE_CHECKING:
    from ..client import VegoClient


class ReportsResource:
    """JSON + CSV report runner.

    Every report exposes two formats:

      * ``.json`` returns ``{"data": [...]}`` for programmatic use.
      * ``.csv`` returns the raw CSV bytes so callers can pipe them to
        disk or to an HTTP response.
    """

    def __init__(self, client: VegoClient) -> None:
        self._client = client

    async def list(self) -> list[Report]:
        """GET ``/api/v1/reports`` — catalogue of available reports."""
        resp = await self._client._request("GET", "/api/v1/reports")
        if isinstance(resp, dict) and "data" in resp:
            return list(resp["data"])
        return resp  # type: ignore[return-value]

    async def run_json(
        self,
        report_id: str,
        params: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        """GET ``/api/v1/reports/{id}.json`` — typed JSON dump."""
        return await self._client._request(
            "GET",
            f"/api/v1/reports/{report_id}.json",
            params=params or {},
        )

    async def run_csv(
        self,
        report_id: str,
        params: dict[str, Any] | None = None,
    ) -> bytes:
        """GET ``/api/v1/reports/{id}.csv`` — raw CSV bytes.

        Save to disk::

            blob = await client.reports.run_csv("device_health")
            Path("report.csv").write_bytes(blob)
        """
        return await self._client._request(
            "GET",
            f"/api/v1/reports/{report_id}.csv",
            params=params or {},
            headers={"Accept": "text/csv"},
            response_type="bytes",
        )


__all__ = ["ReportsResource"]
