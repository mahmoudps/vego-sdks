import { describe, expect, it, vi } from "vitest";

import { VegoClient } from "../client.js";

describe("CommandsResource", () => {
  it.each([
    ["unlock", (client: VegoClient) => client.commands.unlock("device-1", { userId: 42 }), { name: "unlock", user_id: 42 }],
    ["lock", (client: VegoClient) => client.commands.lock("device-1"), { name: "lock" }],
    [
      "unlockExternal",
      (client: VegoClient) => client.commands.unlockExternal("device-1", "helmet"),
      { name: "unlock_external", target: "helmet" },
    ],
    [
      "lockExternal",
      (client: VegoClient) => client.commands.lockExternal("device-1", "battery"),
      { name: "lock_external", target: "battery" },
    ],
    [
      "batterySwap",
      (client: VegoClient) => client.commands.batterySwap("device-1", "unlock"),
      { name: "battery_swap", operation: "unlock" },
    ],
  ])("%s sends the canonical command name unchanged", async (_label, call, expectedCommand) => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ status: "queued", code: 202 }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
    const client = new VegoClient({
      baseUrl: "https://example.invalid",
      apiKey: "vego_iot_test",
      fetch: fetchMock as unknown as typeof fetch,
    });

    await call(client);

    const [, init] = fetchMock.mock.calls[0] as unknown as [RequestInfo | URL, RequestInit];
    const body = JSON.parse(String(init.body));
    expect(body.device_id).toBe("device-1");
    expect(body.command).toEqual(expect.objectContaining(expectedCommand));
    expect(body.command.idempotency_key).toEqual(expect.any(String));
  });

  it("setLed sends the M131-compatible light command", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ status: "queued", code: 202 }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
    const client = new VegoClient({
      baseUrl: "https://example.invalid",
      apiKey: "vego_iot_test",
      fetch: fetchMock as unknown as typeof fetch,
    });

    await client.commands.setLed("device-1", "on");

    const [url, init] = fetchMock.mock.calls[0] as unknown as [RequestInfo | URL, RequestInit];
    expect(String(url)).toBe("https://example.invalid/api/v1/commands");
    expect(init.method).toBe("POST");
    const body = JSON.parse(String(init.body));
    expect(body.device_id).toBe("device-1");
    expect(body.command).toEqual(expect.objectContaining({
      name: "set_led",
      head_light: "on",
      rear_light: "off",
    }));
    expect(body.command.idempotency_key).toEqual(expect.any(String));
  });
});
