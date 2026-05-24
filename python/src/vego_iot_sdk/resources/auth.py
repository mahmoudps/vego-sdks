"""``/auth/*`` — login + identity surface."""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

from ..types import AuthSession

if TYPE_CHECKING:
    from ..client import VegoClient


class AuthResource:
    """Email/password login + JWT lifecycle helpers."""

    def __init__(self, client: VegoClient) -> None:
        self._client = client

    async def login(
        self,
        email: str,
        password: str,
        *,
        persist: bool = True,
    ) -> AuthSession:
        """POST ``/api/v1/auth/login``.

        Persists the returned JWT on the client by default so subsequent
        calls authenticate automatically; pass ``persist=False`` to opt
        out (e.g. when probing credentials without disturbing the active
        session).
        """
        session = await self._client._request(
            "POST",
            "/api/v1/auth/login",
            json={"email": email, "password": password},
        )
        if persist and isinstance(session, dict) and session.get("access_token"):
            self._client.set_token(session["access_token"])
        return session  # type: ignore[return-value]

    async def me(self) -> dict[str, Any]:
        """GET ``/api/v1/auth/me`` — claims echo for the active token."""
        return await self._client._request("GET", "/api/v1/auth/me")

    async def refresh(self) -> AuthSession:
        """POST ``/api/v1/auth/refresh`` — rotate the bearer JWT."""
        session = await self._client._request("POST", "/api/v1/auth/refresh")
        if isinstance(session, dict) and session.get("access_token"):
            self._client.set_token(session["access_token"])
        return session  # type: ignore[return-value]

    def logout(self) -> None:
        """Drop the cached JWT. Does NOT call the engine — the engine's
        ``/auth/logout`` is best-effort because JWTs are stateless."""
        self._client.set_token(None)


__all__ = ["AuthResource"]
