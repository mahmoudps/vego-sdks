"""Jittered exponential backoff for transient SDK failures.

Defaults to 5 attempts, 500 ms base, 30 s cap, full-jitter — the AWS
Architecture Blog "full jitter" recipe. Retries on network errors and
any error carrying ``status >= 500`` (so :class:`VegoServerError` and
``httpx`` transport failures both qualify).

The clock and PRNG are injectable so unit tests can pin both — the
real defaults use :func:`random.random` and :func:`asyncio.sleep`.

Usage::

    # Functional form
    out = await with_retry(lambda: client.devices.list(), max_attempts=5)

    # Decorator form — works on any coroutine function
    @retry(max_attempts=3)
    async def fetch_health():
        return await client.health.healthz()
"""

from __future__ import annotations

import asyncio
import functools
import random as _random
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from typing import Any, Literal, TypeVar

from ..errors import VegoError, VegoRateLimitError, VegoServerError

T = TypeVar("T")

JitterMode = Literal["full", "equal", "none"]


@dataclass
class RetryPolicy:
    """Tunable knobs for :func:`with_retry` and :func:`retry`."""

    max_attempts: int = 5
    base_ms: float = 500.0
    cap_ms: float = 30_000.0
    jitter: JitterMode = "full"
    retry_on: Callable[[BaseException], bool] | None = None
    random: Callable[[], float] = _random.random
    sleep: Callable[[float], Awaitable[None]] | None = None


def default_retry_on(err: BaseException) -> bool:
    """Default retryability predicate.

    Retries on:
      * 5xx engine errors (``VegoServerError`` / any error with ``.status`` ≥ 500).
      * 429 rate-limit responses.
      * httpx transport / timeout errors and generic ``OSError``.
    """
    if isinstance(err, VegoServerError):
        return True
    if isinstance(err, VegoRateLimitError):
        return True
    status = getattr(err, "status", None)
    if isinstance(status, int) and status >= 500:
        return True
    # httpx errors live under httpx.HTTPError; fall back to module name
    # matching so we don't drag httpx into a non-network import path.
    module = getattr(type(err), "__module__", "")
    if module.startswith("httpx."):
        return True
    return isinstance(err, (TimeoutError, ConnectionError, OSError)) and not isinstance(err, VegoError)


def _compute_backoff(
    attempt: int,
    base_ms: float,
    cap_ms: float,
    jitter: JitterMode,
    random_: Callable[[], float],
) -> float:
    raw = min(cap_ms, base_ms * (2 ** (attempt - 1)))
    if jitter == "none":
        return raw
    if jitter == "equal":
        return raw / 2 + random_() * (raw / 2)
    return random_() * raw


async def with_retry(
    fn: Callable[[], Awaitable[T]],
    *,
    max_attempts: int = 5,
    base_ms: float = 500.0,
    cap_ms: float = 30_000.0,
    jitter: JitterMode = "full",
    retry_on: Callable[[BaseException], bool] | None = None,
    random: Callable[[], float] | None = None,
    sleep: Callable[[float], Awaitable[None]] | None = None,
) -> T:
    """Invoke ``fn`` with exponential backoff on transient failures.

    See :class:`RetryPolicy` for the default-tuning rationale.
    """
    predicate = retry_on or default_retry_on
    rng = random or _random.random

    async def _default_sleep(seconds: float) -> None:
        await asyncio.sleep(seconds)

    sleeper = sleep or _default_sleep

    attempt = 0
    while True:
        attempt += 1
        try:
            return await fn()
        except BaseException as err:
            last = attempt >= max_attempts
            if last or not predicate(err):
                raise
            delay_ms = _compute_backoff(attempt, base_ms, cap_ms, jitter, rng)
            await sleeper(delay_ms / 1000.0)


def retry(
    *,
    max_attempts: int = 5,
    base_ms: float = 500.0,
    cap_ms: float = 30_000.0,
    jitter: JitterMode = "full",
    retry_on: Callable[[BaseException], bool] | None = None,
    random: Callable[[], float] | None = None,
    sleep: Callable[[float], Awaitable[None]] | None = None,
) -> Callable[[Callable[..., Awaitable[T]]], Callable[..., Awaitable[T]]]:
    """Decorator form of :func:`with_retry`.

    Example::

        @retry(max_attempts=3)
        async def get_devices():
            return await client.devices.list()
    """

    def decorator(fn: Callable[..., Awaitable[T]]) -> Callable[..., Awaitable[T]]:
        @functools.wraps(fn)
        async def wrapper(*args: Any, **kwargs: Any) -> T:
            return await with_retry(
                lambda: fn(*args, **kwargs),
                max_attempts=max_attempts,
                base_ms=base_ms,
                cap_ms=cap_ms,
                jitter=jitter,
                retry_on=retry_on,
                random=random,
                sleep=sleep,
            )

        return wrapper

    return decorator


__all__ = [
    "JitterMode",
    "RetryPolicy",
    "default_retry_on",
    "retry",
    "with_retry",
]
