import { describe, expect, it, vi } from "vitest";

import { collect, paginate, type FetchPage } from "../paginate.js";

interface Item {
  id: number;
}

function makePager(pages: Array<{ data: Item[]; next: string | null }>): FetchPage<Item> {
  const fn = vi.fn(async (cursor: string | null) => {
    const idx =
      cursor === null
        ? 0
        : pages.findIndex((_, i) => i > 0 && pages[i - 1].next === cursor);
    if (idx < 0) throw new Error(`unknown cursor: ${cursor}`);
    const page = pages[idx];
    return { data: page.data, meta: { next_cursor: page.next } };
  });
  return fn;
}

describe("paginate", () => {
  it("yields every item across pages and stops when next_cursor is null", async () => {
    const fetchPage = makePager([
      { data: [{ id: 1 }, { id: 2 }], next: "c1" },
      { data: [{ id: 3 }], next: "c2" },
      { data: [{ id: 4 }, { id: 5 }], next: null },
    ]);
    const out: Item[] = [];
    for await (const it of paginate(fetchPage)) out.push(it);
    expect(out.map((x) => x.id)).toEqual([1, 2, 3, 4, 5]);
    expect((fetchPage as unknown as ReturnType<typeof vi.fn>).mock.calls.length).toBe(3);
  });

  it("handles an empty first page gracefully", async () => {
    const fetchPage: FetchPage<Item> = async () => ({
      data: [],
      meta: { next_cursor: null },
    });
    const items = await collect(paginate(fetchPage));
    expect(items).toEqual([]);
  });

  it("collect respects the max cap and short-circuits the iteration", async () => {
    const fetchPage = makePager([
      { data: [{ id: 1 }, { id: 2 }], next: "c1" },
      { data: [{ id: 3 }, { id: 4 }], next: "c2" },
      { data: [{ id: 5 }], next: null },
    ]);
    const items = await collect(paginate(fetchPage), 3);
    expect(items.map((x) => x.id)).toEqual([1, 2, 3]);
    // Should have fetched two pages, never the third.
    expect((fetchPage as unknown as ReturnType<typeof vi.fn>).mock.calls.length).toBe(2);
  });

  it("aborts when the server returns the same cursor twice in a row", async () => {
    const buggy: FetchPage<Item> = async (cursor) => {
      if (cursor === null) {
        return { data: [{ id: 1 }], meta: { next_cursor: "loop" } };
      }
      return { data: [{ id: 2 }], meta: { next_cursor: "loop" } };
    };
    await expect(collect(paginate(buggy))).rejects.toThrow(/same next_cursor/);
  });
});
