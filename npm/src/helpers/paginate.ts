/**
 * Cursor-pagination helper.
 *
 * Most ``/api/v1`` list endpoints return ``{ data, meta: { next_cursor } }``
 * where ``next_cursor`` is opaque and ``null`` on the last page. This
 * helper wraps the loop so callers can write
 *
 *     for await (const dev of paginate((cursor) => vego.devices.listPage({ cursor }))) {
 *       …
 *     }
 *
 * or materialise everything with ``collect()``. A few guard rails:
 *
 *   - Stops as soon as ``next_cursor`` is ``null`` / ``undefined``.
 *   - Refuses to loop if the same cursor is returned twice in a row
 *     (server-side bug → fail loud rather than burn forever).
 *   - ``collect`` accepts an optional ``max`` to cap memory pressure.
 */

export interface Page<T> {
  data: T[];
  meta: { next_cursor: string | null };
}

export type FetchPage<T> = (cursor: string | null) => Promise<Page<T>>;

export async function* paginate<T>(fetchPage: FetchPage<T>): AsyncIterable<T> {
  let cursor: string | null = null;
  let lastCursor: string | null = null;
  let firstPage = true;

  while (true) {
    const page = await fetchPage(cursor);
    for (const item of page.data) {
      yield item;
    }

    const next = page.meta?.next_cursor ?? null;
    if (next === null || next === undefined) return;

    if (!firstPage && next === lastCursor) {
      throw new Error(
        `paginate: server returned the same next_cursor twice in a row (${next!}); refusing to loop`,
      );
    }

    lastCursor = cursor;
    cursor = next;
    firstPage = false;
  }
}

/**
 * Drain an async iterable into an array. Pass ``max`` to truncate; when
 * ``max`` is reached the iterator is left open (callers can resume by
 * iterating manually).
 */
export async function collect<T>(
  iter: AsyncIterable<T>,
  max?: number,
): Promise<T[]> {
  const out: T[] = [];
  for await (const x of iter) {
    out.push(x);
    if (max !== undefined && out.length >= max) break;
  }
  return out;
}
