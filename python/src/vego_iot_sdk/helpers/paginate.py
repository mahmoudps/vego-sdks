"""Cursor pagination helper.

Most ``/api/v1`` list endpoints return ``{"data": [...], "meta": {"next_cursor": ...}}``
where ``next_cursor`` is opaque and ``None`` on the last page. This
helper wraps the loop so callers can write::

    async for dev in paginate(lambda cursor: client.devices.list_page(cursor=cursor)):
        ...

or materialise everything with :func:`collect`.

Guard rails:

  * Stops as soon as ``next_cursor`` is ``None`` / missing.
  * Refuses to loop if the same cursor is returned twice in a row
    (server-side bug → fail loud rather than burn forever).
  * :func:`collect` accepts an optional ``max`` to cap memory pressure.
"""

from __future__ import annotations

from collections.abc import AsyncIterable, AsyncIterator, Awaitable, Callable, Mapping
from typing import (
    Any,
    TypeVar,
)

T = TypeVar("T")

FetchPage = Callable[[str | None], Awaitable[Mapping[str, Any]]]


async def paginate(fetch_page: FetchPage) -> AsyncIterator[Any]:
    """Yield items from a cursor-paginated endpoint, one at a time.

    Parameters
    ----------
    fetch_page:
        Coroutine taking the current cursor (or ``None`` for the first
        page) and returning ``{"data": [...], "meta": {"next_cursor": ...}}``.

    Yields
    ------
    Individual rows from the ``data`` array of each page.
    """
    cursor: str | None = None
    last_cursor: str | None = None
    first_page = True

    while True:
        page = await fetch_page(cursor)
        data = page.get("data", []) if isinstance(page, Mapping) else []
        for item in data:
            yield item

        meta = page.get("meta") if isinstance(page, Mapping) else None
        next_cursor: str | None = None
        if isinstance(meta, Mapping):
            next_cursor = meta.get("next_cursor")  # type: ignore[assignment]
        if next_cursor in (None, ""):
            return

        if not first_page and next_cursor == last_cursor:
            raise RuntimeError(
                "paginate: server returned the same next_cursor twice in a row "
                f"({next_cursor!r}); refusing to loop"
            )

        last_cursor = cursor
        cursor = next_cursor
        first_page = False


async def collect(iterable: AsyncIterable[T], max: int | None = None) -> list[T]:
    """Drain an async iterable into a list.

    Pass ``max`` to truncate; when ``max`` is reached the iterator is
    left open (callers can resume by iterating manually).
    """
    out: list[T] = []
    async for item in iterable:
        out.append(item)
        if max is not None and len(out) >= max:
            break
    return out


__all__ = ["FetchPage", "collect", "paginate"]
