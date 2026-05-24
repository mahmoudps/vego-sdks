"""``/operators/*`` — admin operator (user) management."""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

from ..types import UUID, Operator

if TYPE_CHECKING:
    from ..client import VegoClient


class OperatorsResource:
    """Admin scope — list, invite, patch, revoke operators."""

    def __init__(self, client: VegoClient) -> None:
        self._client = client

    async def list(self) -> list[Operator]:
        """GET ``/api/v1/operators`` — every operator on the tenant."""
        resp = await self._client._request("GET", "/api/v1/operators")
        if isinstance(resp, dict) and "data" in resp:
            return list(resp["data"])
        return resp  # type: ignore[return-value]

    async def invite(self, body: dict[str, Any]) -> Operator:
        """POST ``/api/v1/operators/invite`` — provision a new operator and
        mail them the temporary password."""
        return await self._client._request(
            "POST", "/api/v1/operators/invite", json=body
        )

    async def patch(self, operator_id: UUID, body: dict[str, Any]) -> Operator:
        """PATCH ``/api/v1/operators/{id}`` — change role / display name /
        locale."""
        return await self._client._request(
            "PATCH", f"/api/v1/operators/{operator_id}", json=body
        )

    async def delete(self, operator_id: UUID) -> dict[str, Any]:
        """DELETE ``/api/v1/operators/{id}`` — hard revoke. Sessions drop
        immediately."""
        return await self._client._request(
            "DELETE", f"/api/v1/operators/{operator_id}"
        )


__all__ = ["OperatorsResource"]
