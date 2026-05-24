"""``/ota/campaigns/*`` — wave-based OTA rollout orchestration.

A campaign targets a device cohort (``target_filter``) with a firmware
image and stages the rollout in waves driven by ``rollout_policy``.
State transitions: ``draft → running ⇄ paused → completed | aborted``;
``rollback`` swaps the firmware back to the previous image on every
device the campaign already touched.
"""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

from ..types import UUID, OtaCampaign, OtaCampaignStatus

if TYPE_CHECKING:
    from ..client import VegoClient


class OtaCampaignsResource:
    """Create, observe, and steer staged OTA rollouts."""

    def __init__(self, client: VegoClient) -> None:
        self._client = client

    async def list(
        self,
        *,
        status_filter: OtaCampaignStatus | str | None = None,
    ) -> list[OtaCampaign]:
        """GET ``/api/v1/ota/campaigns`` — list, optionally filtered."""
        params: dict[str, Any] = {}
        if status_filter is not None:
            params["status_filter"] = status_filter
        resp = await self._client._request(
            "GET", "/api/v1/ota/campaigns", params=params
        )
        if isinstance(resp, dict) and "data" in resp:
            return list(resp["data"])
        return resp  # type: ignore[return-value]

    async def create(self, body: dict[str, Any]) -> OtaCampaign:
        """POST ``/api/v1/ota/campaigns`` — draft a new campaign.
        ``status`` is ``"draft"`` until :meth:`start` is called."""
        return await self._client._request(
            "POST", "/api/v1/ota/campaigns", json=body
        )

    async def get(self, campaign_id: UUID) -> OtaCampaign:
        """GET ``/api/v1/ota/campaigns/{id}``."""
        return await self._client._request(
            "GET", f"/api/v1/ota/campaigns/{campaign_id}"
        )

    async def devices(self, campaign_id: UUID) -> list[dict[str, Any]]:
        """GET ``/api/v1/ota/campaigns/{id}/devices`` — per-device rollout
        state."""
        resp = await self._client._request(
            "GET", f"/api/v1/ota/campaigns/{campaign_id}/devices"
        )
        if isinstance(resp, dict) and "data" in resp:
            return list(resp["data"])
        return resp  # type: ignore[return-value]

    async def start(self, campaign_id: UUID) -> OtaCampaign:
        """POST ``.../start`` — kick off the first wave."""
        return await self._lifecycle(campaign_id, "start")

    async def pause(self, campaign_id: UUID) -> OtaCampaign:
        """POST ``.../pause`` — stop launching new waves; in-flight ones
        finish."""
        return await self._lifecycle(campaign_id, "pause")

    async def resume(self, campaign_id: UUID) -> OtaCampaign:
        """POST ``.../resume`` — resume a paused campaign from the next
        wave."""
        return await self._lifecycle(campaign_id, "resume")

    async def abort(self, campaign_id: UUID) -> OtaCampaign:
        """POST ``.../abort`` — terminal stop; in-flight installs are
        cancelled best-effort."""
        return await self._lifecycle(campaign_id, "abort")

    async def rollback(self, campaign_id: UUID) -> OtaCampaign:
        """POST ``.../rollback`` — install the previous firmware on every
        device the campaign already touched."""
        return await self._lifecycle(campaign_id, "rollback")

    async def _lifecycle(self, campaign_id: UUID, action: str) -> OtaCampaign:
        return await self._client._request(
            "POST",
            f"/api/v1/ota/campaigns/{campaign_id}/{action}",
        )


__all__ = ["OtaCampaignsResource"]
