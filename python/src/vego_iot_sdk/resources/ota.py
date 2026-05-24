"""``/ota/*`` — firmware image catalogue + jobs."""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

from ..types import FirmwareImage, OtaJob

if TYPE_CHECKING:
    from ..client import VegoClient


class OtaResource:
    """Manage firmware images and one-shot OTA jobs.

    For staged rollouts across a cohort, use :class:`OtaCampaignsResource`.
    """

    def __init__(self, client: VegoClient) -> None:
        self._client = client

    async def list(self) -> list[FirmwareImage]:
        """GET ``/api/v1/ota/firmware`` — every uploaded image."""
        return await self._client._request("GET", "/api/v1/ota/firmware")

    async def upload(
        self,
        *,
        vendor: str,
        hardware_type: str,
        version: str,
        file: bytes,
        filename: str | None = None,
        notes: str | None = None,
    ) -> FirmwareImage:
        """POST ``/api/v1/ota/firmware`` — multipart upload of a firmware
        image. ``file`` is the binary payload; ``filename`` defaults to
        ``{vendor}-{version}.bin``."""
        data: dict[str, Any] = {
            "vendor": vendor,
            "hardware_type": hardware_type,
            "version": version,
        }
        if notes is not None:
            data["notes"] = notes
        files = {
            "file": (
                filename or f"{vendor}-{version}.bin",
                bytes(file),
                "application/octet-stream",
            ),
        }
        return await self._client._request(
            "POST",
            "/api/v1/ota/firmware",
            data=data,
            files=files,
        )

    async def jobs(self) -> list[OtaJob]:
        """GET ``/api/v1/ota/jobs`` — every recent OTA job."""
        return await self._client._request("GET", "/api/v1/ota/jobs")


__all__ = ["OtaResource"]
