"""Exception hierarchy for the Vego IoT SDK.

Every non-2xx response from the engine is mapped to one of the typed
subclasses below. Catch :class:`VegoError` at the top to swallow them
all, or narrow by status family.
"""

from __future__ import annotations

from typing import Any


class VegoError(Exception):
    """Base error raised by every SDK API call.

    Attributes
    ----------
    status:
        HTTP status code returned by the engine (or ``0`` for transport
        / parse failures that never reached an upstream response).
    detail:
        Human-readable error message — taken from the engine's
        ``{"detail": "..."}`` JSON payload when present, otherwise the
        HTTP reason phrase.
    body:
        Raw decoded body of the failed response (``dict``, ``str`` or
        ``None``) — useful when the caller needs the original error
        envelope.
    """

    def __init__(self, status: int, detail: str, body: Any = None) -> None:
        super().__init__(f"Vego API error {status}: {detail}")
        self.status = status
        self.detail = detail
        self.body = body


class VegoAuthError(VegoError):
    """Raised on 401 / 403 — token missing, expired, or insufficient scope."""


class VegoNotFoundError(VegoError):
    """Raised on 404 — target resource does not exist."""


class VegoRateLimitError(VegoError):
    """Raised on 429 — caller exceeded their quota."""


class VegoServerError(VegoError):
    """Raised on 5xx — engine-side failure; usually safe to retry."""


def from_response(status: int, detail: str, body: Any = None) -> VegoError:
    """Construct the most specific :class:`VegoError` subclass for ``status``."""
    if status in (401, 403):
        return VegoAuthError(status, detail, body)
    if status == 404:
        return VegoNotFoundError(status, detail, body)
    if status == 429:
        return VegoRateLimitError(status, detail, body)
    if status >= 500:
        return VegoServerError(status, detail, body)
    return VegoError(status, detail, body)


__all__ = [
    "VegoAuthError",
    "VegoError",
    "VegoNotFoundError",
    "VegoRateLimitError",
    "VegoServerError",
    "from_response",
]
