"""Pytest fixtures shared across the SDK suite."""

from __future__ import annotations

import pytest

# pytest-asyncio plugin is auto-loaded from the project ini config
# (``asyncio_mode = "auto"``); no manual marker required.


@pytest.fixture
def base_url() -> str:
    return "https://app.iot.vego.sa"
