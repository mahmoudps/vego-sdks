import { describe, expect, it } from "vitest";

import { VegoClient } from "../index.js";

describe("VegoClient.twinStream", () => {
  it("subscribes to the canonical Device Twin reported websocket feed", () => {
    const urls: string[] = [];
    const headers: Array<Record<string, string> | undefined> = [];

    class FakeWebSocket {
      readyState = 1;
      onopen: (() => void) | null = null;
      onmessage: ((ev: MessageEvent) => void) | null = null;
      onclose: ((ev: CloseEvent) => void) | null = null;
      onerror: (() => void) | null = null;

      constructor(
        url: string,
        _protocols?: string | string[],
        opts?: { headers?: Record<string, string> },
      ) {
        urls.push(url);
        headers.push(opts?.headers);
      }

      close() {
        this.readyState = 3;
      }
    }

    const vego = new VegoClient({
      baseUrl: "https://app.iot.vego.sa",
      apiKey: "vego_iot_test",
    });
    const stream = vego.twinStream({
      device_id: "device-1",
      WebSocketImpl: FakeWebSocket as unknown as typeof WebSocket,
    });
    stream.close();

    expect(urls).toEqual(["wss://app.iot.vego.sa/ws?subscribe=device_twin.reported.patch"]);
    expect(headers).toEqual([{ Authorization: "Bearer vego_iot_test" }]);
  });
});
