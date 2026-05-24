"""Retry helper — exponential backoff + retry-on predicate."""

from __future__ import annotations

import pytest
from vego_iot_sdk import (
    VegoError,
    VegoNotFoundError,
    VegoServerError,
    retry,
    with_retry,
)
from vego_iot_sdk.helpers.retry import _compute_backoff, default_retry_on


async def test_with_retry_succeeds_on_second_attempt() -> None:
    calls = {"n": 0}

    async def flaky() -> str:
        calls["n"] += 1
        if calls["n"] < 2:
            raise VegoServerError(503, "unavailable")
        return "ok"

    out = await with_retry(
        flaky,
        max_attempts=5,
        base_ms=1,
        cap_ms=1,
        jitter="none",
    )
    assert out == "ok"
    assert calls["n"] == 2


async def test_with_retry_decorator_form_succeeds_on_second_attempt() -> None:
    calls = {"n": 0}

    @retry(max_attempts=5, base_ms=1, cap_ms=1, jitter="none")
    async def flaky() -> int:
        calls["n"] += 1
        if calls["n"] < 2:
            raise VegoServerError(503, "x")
        return 42

    assert await flaky() == 42
    assert calls["n"] == 2


async def test_with_retry_does_not_retry_4xx() -> None:
    calls = {"n": 0}

    async def flaky() -> None:
        calls["n"] += 1
        raise VegoNotFoundError(404, "missing")

    with pytest.raises(VegoNotFoundError):
        await with_retry(flaky, max_attempts=5, base_ms=1, cap_ms=1, jitter="none")
    assert calls["n"] == 1  # gave up on first try


async def test_with_retry_exhausts_max_attempts() -> None:
    calls = {"n": 0}

    async def always_fails() -> None:
        calls["n"] += 1
        raise VegoServerError(503, "down")

    with pytest.raises(VegoServerError):
        await with_retry(
            always_fails, max_attempts=3, base_ms=1, cap_ms=1, jitter="none"
        )
    assert calls["n"] == 3


def test_default_retry_on_predicate() -> None:
    assert default_retry_on(VegoServerError(500, "x")) is True
    assert default_retry_on(VegoError(400, "x")) is False
    assert default_retry_on(VegoNotFoundError(404, "x")) is False
    assert default_retry_on(OSError("network")) is True


def test_compute_backoff_grows_then_caps() -> None:
    # Pin the PRNG so the test is deterministic.
    rng = lambda: 0.5  # noqa: E731
    # 100, 200, 400, 800 grow; cap at 500.
    assert _compute_backoff(1, 100, 500, "none", rng) == 100
    assert _compute_backoff(2, 100, 500, "none", rng) == 200
    assert _compute_backoff(3, 100, 500, "none", rng) == 400
    assert _compute_backoff(4, 100, 500, "none", rng) == 500
    # Full jitter halves on the chosen rng=0.5.
    assert _compute_backoff(2, 100, 500, "full", rng) == 100
