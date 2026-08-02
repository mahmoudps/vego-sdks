# @vego/iot-sdk

Official TypeScript / JavaScript SDK for the Vego IoT Engine — a typed REST + WebSocket client for fleet, telematics, and lock-management workflows.

![license](https://img.shields.io/badge/license-proprietary-blue)
![node](https://img.shields.io/badge/node-%E2%89%A518-brightgreen)

Universal across vendor adapters (Omni TCP/MQTT/BLE, TBIT TCP_BINARY/MQTT, future plug-ins). Works in browsers, Node 18+, Deno, Bun, and Cloudflare Workers. Zero runtime dependencies.

## Installation

Supported install today, pinned to the immutable public SDK release:

```bash
npm install https://github.com/mahmoudps/vego-sdks/archive/refs/tags/sdks-v0.2.0.tar.gz
```

Future registry command, after npm publication and clean smoke install
are confirmed:

```bash
npm install @vego/iot-sdk
# or
yarn add @vego/iot-sdk
# or
pnpm add @vego/iot-sdk
```

Pin release tags for production. Current release metadata is in
[`../VERSION`](../VERSION) and [`../sdk-manifest.json`](../sdk-manifest.json)
in the public SDK repo.

## Quickstart

```ts
import { VegoClient } from "@vego/iot-sdk";

const vego = new VegoClient({ baseUrl: "https://app.iot.vego.sa" });
await vego.auth.login("admin@vego.sa", process.env.VEGO_PASSWORD!);

const devices = await vego.devices.list({ vendor: "tbit" });
const matrix = await vego.commands.matrix({ device_id: devices[0].id });
if (!vego.commands.supportsCommand(matrix.data, "unlock")) {
  throw new Error("unlock is not supported by this product/adapter");
}
await vego.commands.dispatch(devices[0].id, { name: "unlock" }, { transport: "mqtt" });

const twin = await vego.devices.twin(devices[0].id);
console.log(twin.reported?.locks);

const stream = vego.twinStream({ device_id: devices[0].id });
for await (const ev of stream) console.log(ev);
```

## Authentication

Two interchangeable credential shapes ride the same `Authorization: Bearer` header — the server discriminates by token prefix.

```ts
// Operator JWT — short-lived, exchanged via auth.login().
await vego.auth.login("admin@vego.sa", "…");

// Long-lived API key (token starts with vego_iot_…).
const vego = new VegoClient({
  baseUrl: "https://app.iot.vego.sa",
  apiKey: process.env.VEGO_API_KEY,
});
```

The cached token is reused on every REST request. Programmatic
WebSocket clients send it as `Authorization: Bearer <token>` during the
handshake; the SDK never places credentials in the WebSocket URL. Call
`vego.auth.logout()` to clear it locally.

## Resources

| Resource | Description | Example |
| -------- | ----------- | ------- |
| `vego.auth` | Login flow and session inspection | `vego.auth.login(email, password)` |
| `vego.devices` | Fleet inventory and per-device sessions | `vego.devices.list({ vendor: "tbit" })` |
| `vego.commands` | Read the strict command matrix and dispatch supported commands | `vego.commands.matrix({ device_id: id })` |
| `vego.events` | Historical canonical-event query | `vego.events.query({ kind: "alarm" })` |
| `vego.vendors` | Vendor adapters and per-adapter catalog | `vego.vendors.catalog("tbit.v103_scooter.mqtt")` |
| `vego.products` | Product catalogue + docs | `vego.products.get("m131-scooter")` |
| `vego.geofences` | Shapes, live status, rule simulation | `vego.geofences.statusFor(id)` |
| `vego.ota` | Firmware images + OTA jobs | `vego.ota.upload({ vendor, hardwareType, version, file })` |
| `vego.otaCampaigns` | Wave rollout orchestration | `vego.otaCampaigns.start(id)` |
| `vego.maintenance` | Maintenance task ledger | `vego.maintenance.close(id)` |
| `vego.notifications` | Feed, ack, dismiss, unacked view | `vego.notifications.unacked()` |
| `vego.reports` | JSON and CSV report runs | `vego.reports.runJson("device-health")` |
| `vego.operators` | Operator invite / role management | `vego.operators.invite({...})` |
| `vego.tenants` | Tenant quotas and usage | `vego.tenants.patch(slug, patch)` |
| `vego.me` | Caller profile, audit, export/delete | `vego.me.dataExport()` |
| `vego.audit` | Admin-wide audit log | `vego.audit.list({ limit: 100 })` |
| `vego.simulators` | Headless device simulators (dev / staging) | `vego.simulators.spawn({ vendor, count })` |
| `vego.health` | Liveness + readiness probes | `vego.health.healthz()` |
| `vego.status` | Subsystem + adapter status snapshot | `vego.status.get()` |
| `vego.admin.apiKeys` | Mint, list, revoke long-lived API keys | `vego.admin.apiKeys.create({ name, role })` |
| `vego.admin.webhooks` | Outbound webhook records + delivery log | `vego.admin.webhooks.create({ url, event_filter })` |
| `vego.admin.services` | Service-control endpoints (MQTT, plugins, cache) | `vego.admin.services.pluginsReload()` |

Operational endpoints that stay intentionally low-level (bulk device
actions, notification preferences, simulator scenario authoring,
webhook test/replay, API-key purge, canonical enum introspection) are
reachable through the escape hatch:

```ts
const rows = await vego.request<MyShape>("GET", "/api/v1/admin/audit", {
  query: { since: "2026-05-01T00:00:00Z" },
});
```

## Command compatibility

`vego.commands` includes typed helpers for every hardware-supported
canonical command in the release matrix
[`../contract-tests/command-matrix.json`](../contract-tests/command-matrix.json).
Use the live engine `/api/v1/vendors` and `/api/v1/canonical/schemas`
responses to decide which helpers are valid for a specific adapter,
device kind, and transport. Helper availability does not override the
backend adapter `supports(...)` check.

TBIT V1.0.3 devices are exposed through `tbit.v103_scooter.mqtt`,
`tbit.v103_scooter.tcp_binary`, `tbit.v103_ebike.mqtt`, and
`tbit.v103_ebike.tcp_binary`. For TBIT MQTT, `get_status` is a telemetry
trigger; read `heartbeat`, `location`, `bms_info`, or the Device Twin for
the actual state.

## WebSocket streaming

For current device state, seed from REST and follow the canonical
digital-twin stream:

```ts
const device = await vego.devices.get(deviceId);
const twin = await vego.devices.twin(device.id);
console.log(twin.reported);

const stream = vego.twinStream({ device_id: deviceId });
for await (const ev of stream) {
  console.log(ev.device_twin, ev.patch);
}
```

`device_twin.reported.patch` is emitted after physical telemetry changes
the reported projection. It covers lights, locks, battery, charging,
signal, GPS, ride state, and alarms across all adapters. Treat command
acks as lifecycle events only; a physical state is confirmed when the
reported twin changes.

```ts
await vego.devices.patchTwinDesired(
  deviceId,
  { headlight: "on" },
  { ifMatch: latestTwinEtag },
);
```

Desired writes are optimistic-concurrency protected with `If-Match`;
they do not confirm physical state without a reported Twin patch.

```ts
const stream = vego.stream({
  kinds: ["location", "heartbeat", "alarm"],
  device_id: "8a3f1c20-…",   // optional
  maxAttempts: Infinity,      // default — reconnect forever
  backoffMs: 1_000,           // initial backoff, doubles up to 30s
});

for await (const ev of stream) {
  switch (ev.kind) {
    case "location": /* { lat, lng, speed_kmh, … } */ break;
    case "heartbeat": /* { voltage_pct, csq, charging, … } */ break;
    case "alarm": /* { alarm_type, cleared, … } */ break;
  }
}

stream.close();
```

The stream auto-reconnects with exponential backoff and replays the
subscription filter on every reconnect. For strict gap recovery, persist
the last seen event timestamp/id in your app and query
`vego.events.query(...)` after reconnect.

For Node < 22 (no global `WebSocket`), inject an implementation:

```bash
npm install ws
```

```ts
import { WebSocket } from "ws";
const stream = vego.stream({ WebSocketImpl: WebSocket as never });
```

Browser note: browsers cannot set arbitrary WebSocket headers. Use the
same-origin SPA session cookie for browser streams, or route API-key
streams through a backend service.

## Webhook signature verification

The engine signs outbound webhook deliveries with HMAC-SHA256 over a timestamped envelope (`X-Vego-Signature: t=…, v1=…`). The bundled verifier is timing-safe and works in both Node and browser runtimes:

```ts
import { verifyWebhook, WebhookVerificationError } from "@vego/iot-sdk";

try {
  const event = await verifyWebhook(
    { headers: req.headers, rawBody: rawBody },
    { secret: process.env.VEGO_WEBHOOK_SECRET! },
  );
  console.log(event.eventType, event.body);
} catch (err) {
  if (err instanceof WebhookVerificationError) {
    // err.code is "missing" | "stale" | "bad_signature"
  }
  throw err;
}
```

## Error handling

Every non-2xx response throws a `VegoError` carrying the HTTP status and the engine's `detail` string:

```ts
import { VegoError } from "@vego/iot-sdk";

try {
  await vego.devices.get("does-not-exist");
} catch (e) {
  if (e instanceof VegoError) {
    console.error(`API error ${e.status}: ${e.detail}`);
  }
}
```

## Retry + pagination helpers

Jittered exponential backoff for transient failures:

```ts
import { withRetry } from "@vego/iot-sdk";

const devices = await withRetry(() => vego.devices.list(), {
  maxAttempts: 5,
  baseMs: 500,
  capMs: 30_000,
  jitter: "full",
});
```

Cursor-based pagination for any list endpoint that returns `{ data, meta: { next_cursor } }`:

```ts
import { paginate, collect } from "@vego/iot-sdk";

for await (const row of paginate((cursor) =>
  vego.request("GET", "/api/v1/admin/audit", { query: { cursor } })
)) {
  // ...
}

const all = await collect(paginate(fetchPage), 5_000);
```

## Compatibility

| SDK version | Engine API version | Node | TypeScript |
| ----------- | ------------------ | ---- | ---------- |
| `0.1.x`     | `/api/v1` (current) | `>=18` | `>=5.0` |

The SDK and engine version in lockstep — minor-version bumps land in the same release.

## License

Proprietary — © Vego Group. Use within Vego products and licensed integrations.
