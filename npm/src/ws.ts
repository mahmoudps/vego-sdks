/**
 * WebSocket client — auto-reconnect with exponential backoff and JSON
 * frame parsing. Exposes an async iterable so consumers write
 * straightforward ``for await`` loops:
 *
 *   const stream = client.stream({ kinds: ["location","alarm"] });
 *   for await (const ev of stream) handle(ev);
 *
 * The stream stays open until the consumer calls ``stream.close()`` or
 * the WebSocket fails permanently after `maxAttempts` reconnects.
 */

import type { CanonicalEvent, EventKind } from "./types.js";

export interface StreamOptions {
  /** Filter the WS feed by event kind. Empty / undefined = receive all. */
  kinds?: EventKind[];
  /** Filter by device id. */
  device_id?: string;
  /** Max reconnect attempts before the stream errors out. Default: infinite. */
  maxAttempts?: number;
  /** Initial backoff in ms; doubles each attempt up to 30 s. Default: 1000. */
  backoffMs?: number;
  /** Optional WebSocket implementation override (Node 22+ has a global). */
  WebSocketImpl?: typeof WebSocket;
  /** Called when the underlying socket connects / reconnects. */
  onConnect?: () => void;
  /** Called when the underlying socket closes / errors (non-fatal). */
  onDisconnect?: (reason: string) => void;
}

export interface EventStream extends AsyncIterable<CanonicalEvent> {
  /** Close the stream — releases the WebSocket and resolves the iterator. */
  close(): void;
  /** Whether the underlying socket is currently open. */
  readonly connected: boolean;
}

export function openStream(
  baseUrl: string,
  token: string,
  opts: StreamOptions = {},
): EventStream {
  const url = buildWsUrl(baseUrl, token, opts);
  const WSCtor = opts.WebSocketImpl
    ?? (globalThis as typeof globalThis & { WebSocket?: typeof WebSocket }).WebSocket;
  if (!WSCtor) {
    throw new Error("openStream: no WebSocket implementation available — pass WebSocketImpl in Node < 22");
  }

  const initialBackoff = opts.backoffMs ?? 1_000;
  const maxAttempts = opts.maxAttempts ?? Number.POSITIVE_INFINITY;

  let ws: WebSocket | null = null;
  let attempt = 0;
  let closed = false;
  let resolveNext: ((ev: IteratorResult<CanonicalEvent>) => void) | null = null;
  const buffer: CanonicalEvent[] = [];

  const connect = () => {
    if (closed) return;
    attempt++;
    ws = new WSCtor(url);
    ws.onopen = () => {
      attempt = 0;
      opts.onConnect?.();
    };
    ws.onmessage = (e: MessageEvent) => {
      // The server sends one JSON object per frame.
      try {
        const ev = JSON.parse(typeof e.data === "string" ? e.data : new TextDecoder().decode(e.data as ArrayBuffer)) as CanonicalEvent;
        if (resolveNext) {
          const r = resolveNext;
          resolveNext = null;
          r({ value: ev, done: false });
        } else {
          buffer.push(ev);
          // Cap the in-memory buffer at ~10k events; older entries drop.
          if (buffer.length > 10_000) buffer.splice(0, buffer.length - 10_000);
        }
      } catch {
        // Malformed frame — silently drop. The server only emits JSON.
      }
    };
    ws.onclose = (e: CloseEvent) => {
      opts.onDisconnect?.(`code=${e.code} reason=${e.reason || "—"}`);
      if (closed) return;
      if (attempt >= maxAttempts) {
        closed = true;
        if (resolveNext) {
          resolveNext({ value: undefined as unknown as CanonicalEvent, done: true });
          resolveNext = null;
        }
        return;
      }
      const delay = Math.min(30_000, initialBackoff * 2 ** (attempt - 1));
      setTimeout(connect, delay);
    };
    ws.onerror = () => {
      // The close handler picks up the reconnect; we don't double-schedule.
    };
  };
  connect();

  const iterator: AsyncIterator<CanonicalEvent> = {
    next(): Promise<IteratorResult<CanonicalEvent>> {
      if (buffer.length) {
        return Promise.resolve({ value: buffer.shift()!, done: false });
      }
      if (closed) return Promise.resolve({ value: undefined as unknown as CanonicalEvent, done: true });
      return new Promise((r) => { resolveNext = r; });
    },
    return(): Promise<IteratorResult<CanonicalEvent>> {
      closed = true;
      try { ws?.close(); } catch { /* already closing */ }
      return Promise.resolve({ value: undefined as unknown as CanonicalEvent, done: true });
    },
  };

  return {
    [Symbol.asyncIterator]: () => iterator,
    close() {
      closed = true;
      try { ws?.close(); } catch { /* ignore */ }
      if (resolveNext) {
        resolveNext({ value: undefined as unknown as CanonicalEvent, done: true });
        resolveNext = null;
      }
    },
    get connected() { return ws?.readyState === 1 /* OPEN */; },
  };
}

function buildWsUrl(baseUrl: string, token: string, opts: StreamOptions): string {
  const wsBase = baseUrl.replace(/^http/, "ws").replace(/\/+$/, "");
  const url = new URL(wsBase + "/ws");
  url.searchParams.set("token", token);
  if (opts.device_id) url.searchParams.set("device_id", opts.device_id);
  if (opts.kinds && opts.kinds.length) {
    url.searchParams.set("kinds", opts.kinds.join(","));
  }
  return url.toString();
}
