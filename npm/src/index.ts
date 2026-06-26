/**
 * @vego/iot-sdk — official TypeScript SDK for the Vego IoT Engine.
 *
 * Universal client covering REST + WebSocket. Works in browsers, Node
 * 18+, Deno, Bun and Cloudflare Workers without transitive deps.
 *
 * Quick start:
 *
 * ```ts
 * import { VegoClient } from "@vego/iot-sdk";
 *
 * const vego = new VegoClient({ baseUrl: "https://app.iot.vego.sa" });
 * await vego.auth.login("admin@vego.sa", process.env.VEGO_PASSWORD!);
 *
 * const devices = await vego.devices.list({ vendor: "tbit" });
 * await vego.commands.dispatch(devices[0].id, { name: "unlock" });
 *
 * const stream = vego.stream({ kinds: ["location", "alarm"] });
 * for await (const ev of stream) console.log(ev);
 * ```
 */

import { VegoClient as _VegoClient, supportsCommand } from "./client.js";
import { openStream, type EventStream, type StreamOptions } from "./ws.js";
import type { CommandDispatchOptions, VegoClientOptions } from "./client.js";
import type { DeviceTwinReportedEvent } from "./types.js";

export * from "./types.js";
export * from "./resources/index.js";
export type { StreamOptions, EventStream, VegoClientOptions, CommandDispatchOptions };

export interface TwinStream extends AsyncIterable<DeviceTwinReportedEvent> {
  close(): void;
  readonly connected: boolean;
}

export class VegoClient extends _VegoClient {
  /** Open a long-lived event stream over the engine's WS endpoint. The
   * returned iterable yields canonical events forever (or until you
   * call ``.close()``); auto-reconnects with exponential backoff. */
  stream(opts: StreamOptions = {}): EventStream {
    if (!this.token) {
      throw new Error("VegoClient.stream: not authenticated — call auth.login first");
    }
    return openStream(this.baseUrl, this.token, opts);
  }

  /** Stream Device Twin reported-state patches for one device or the full fleet.
   * Use this when you want the same current state the operator panel renders,
   * instead of reducing raw heartbeat / location / user_behavior events. */
  twinStream(opts: Omit<StreamOptions, "kinds"> = {}): TwinStream {
    return this.stream({ ...opts, kinds: ["device_twin.reported.patch"] }) as TwinStream;
  }
}

export { openStream, supportsCommand };
