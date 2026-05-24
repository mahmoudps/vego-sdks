import { describe, expect, it, vi } from "vitest";

import { VegoClient } from "../client.js";

describe("DevicesResource", () => {
  it("supports fleet filters, summary, and expected-device create", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify([]), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ total: 1, online: 0 }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ id: "dev-1", imei: "8679" }), {
          status: 201,
          headers: { "content-type": "application/json" },
        }),
      );
    const client = new VegoClient({
      baseUrl: "https://example.invalid",
      apiKey: "vego_iot_test",
      fetch: fetchMock as unknown as typeof fetch,
    });

    await client.devices.list({ q: "scooter", status: "online", cursor: "25", limit: 10 });
    const summary = await client.devices.summary();
    const created = await client.devices.create({ imei: "8679", vendor: "omni" });

    expect(String(fetchMock.mock.calls[0][0])).toBe(
      "https://example.invalid/api/v1/devices?q=scooter&status=online&cursor=25&limit=10",
    );
    expect(summary.total).toBe(1);
    expect(created.imei).toBe("8679");
    expect(String(fetchMock.mock.calls[2][0])).toBe("https://example.invalid/api/v1/devices");
    expect(JSON.parse(String((fetchMock.mock.calls[2][1] as RequestInit).body))).toEqual({
      imei: "8679",
      vendor: "omni",
    });
  });

  it("patches Device Twin desired state with an explicit If-Match precondition", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ reported: {}, desired: { headlight: "on" }, delta: {} }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
    const client = new VegoClient({
      baseUrl: "https://example.invalid",
      apiKey: "vego_iot_test",
      fetch: fetchMock as unknown as typeof fetch,
    });

    await client.devices.patchTwinDesired("dev-1", { headlight: "on" }, { ifMatch: '"abc"' });

    const [url, init] = fetchMock.mock.calls[0] as unknown as [RequestInfo | URL, RequestInit];
    expect(String(url)).toBe("https://example.invalid/api/v1/devices/dev-1/twin/desired");
    expect(init?.method).toBe("PATCH");
    expect((init?.headers as Record<string, string>)["If-Match"]).toBe('"abc"');
    expect(JSON.parse(String(init?.body))).toEqual({ patch: { headlight: "on" } });
  });
});
