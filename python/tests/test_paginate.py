"""Pagination helper — drains pages into a flat list."""

from __future__ import annotations

import pytest
from vego_iot_sdk import collect, paginate


async def test_paginate_three_pages_flattened() -> None:
    pages = [
        {"data": [{"id": "1"}, {"id": "2"}], "meta": {"next_cursor": "a"}},
        {"data": [{"id": "3"}, {"id": "4"}], "meta": {"next_cursor": "b"}},
        {"data": [{"id": "5"}], "meta": {"next_cursor": None}},
    ]
    captured: list[str | None] = []

    async def fetch_page(cursor: str | None) -> dict:
        captured.append(cursor)
        if cursor is None:
            return pages[0]
        if cursor == "a":
            return pages[1]
        return pages[2]

    items = await collect(paginate(fetch_page))
    assert [it["id"] for it in items] == ["1", "2", "3", "4", "5"]
    assert captured == [None, "a", "b"]


async def test_paginate_stops_on_missing_next_cursor() -> None:
    async def fetch_page(cursor: str | None) -> dict:
        return {"data": [{"id": "x"}], "meta": {}}

    items = await collect(paginate(fetch_page))
    assert items == [{"id": "x"}]


async def test_paginate_refuses_to_loop_on_duplicate_cursor() -> None:
    async def fetch_page(cursor: str | None) -> dict:
        # Same cursor every time after the first — server bug.
        return {"data": [{"id": "y"}], "meta": {"next_cursor": "stuck"}}

    with pytest.raises(RuntimeError, match="same next_cursor"):
        await collect(paginate(fetch_page))


async def test_collect_respects_max() -> None:
    pages = [
        {"data": [{"id": str(i)} for i in range(10)], "meta": {"next_cursor": "a"}},
        {"data": [{"id": str(i)} for i in range(10, 20)], "meta": {"next_cursor": None}},
    ]

    async def fetch_page(cursor: str | None) -> dict:
        return pages[0] if cursor is None else pages[1]

    items = await collect(paginate(fetch_page), max=5)
    assert len(items) == 5


async def test_paginate_empty_page() -> None:
    async def fetch_page(cursor: str | None) -> dict:
        return {"data": [], "meta": {"next_cursor": None}}

    items = await collect(paginate(fetch_page))
    assert items == []
