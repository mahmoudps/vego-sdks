# vego_iot

Official Flutter / Dart SDK for the Vego IoT Engine — a typed REST + WebSocket client for fleet, telematics, and lock-management workflows.

![license](https://img.shields.io/badge/license-proprietary-blue)
![dart](https://img.shields.io/badge/dart-%E2%89%A53.0-0175c2)

Universal across vendor adapters (Omni TCP/MQTT/BLE, TBIT TCP_BINARY/MQTT, future plug-ins). Dart 3+, Flutter 3.10+. Runtime deps: `http`, `web_socket_channel`, `meta`, and `crypto`.

## Installation

Supported install today, pinned to the immutable public SDK release:

```yaml
dependencies:
  vego_iot:
    git:
      url: https://github.com/mahmoudps/vego-sdks
      ref: sdks-v0.2.0
      path: flutter
```

```bash
flutter pub get
```

Future registry dependency, after pub.dev publication and clean smoke
install are confirmed:

```yaml
dependencies:
  vego_iot: ^0.2.0
```

## Quickstart

```dart
import 'package:vego_iot/vego_iot.dart';

final vego = VegoClient(baseUrl: 'https://app.iot.vego.sa');
await vego.auth.login('admin@vego.sa', const String.fromEnvironment('VEGO_PASSWORD'));

final devices = await vego.devices.list(vendor: 'tbit');
final matrixRaw = await vego.commands.matrix(deviceId: devices.first.id);
final matrix = ((matrixRaw['data'] as List?) ?? const [])
    .map((row) => CommandMatrixEntry.fromJson(Map<String, dynamic>.from(row as Map)))
    .toList();
if (!vego.commands.supportsCommand(matrix, 'unlock')) {
  throw StateError('unlock is not supported by this product/adapter');
}
await vego.commands.dispatch(devices.first.id, Commands.unlock(), transport: 'mqtt');

final twin = await vego.devices.twin(devices.first.id);
debugPrint(twin['reported'].toString());

final sub = vego.twinStream(deviceId: devices.first.id)
    .listen((ev) => debugPrint('${ev.deviceId}: ${ev.deviceTwin}'));

// later:
await sub.cancel();
vego.close();
```

## Authentication

Two interchangeable credential shapes — both ride the same `Authorization: Bearer` header.

```dart
// Operator JWT — short-lived, exchanged at login.
await vego.auth.login('admin@vego.sa', '…');

// Long-lived API key (starts with `vego_iot_…`).
final vego = VegoClient(
  baseUrl: 'https://app.iot.vego.sa',
  apiKey: 'vego_iot_…',
);
```

For long-lived mobile sessions, pair with `flutter_secure_storage` to persist the token across app restarts. `vego.auth.logout()` clears the in-memory copy.

## Resources

| Resource | Description | Example |
| -------- | ----------- | ------- |
| `vego.auth` | Login flow and session inspection | `vego.auth.login(email, password)` |
| `vego.devices` | Fleet inventory and per-device sessions | `vego.devices.list(vendor: 'tbit')` |
| `vego.commands` | Read the strict command matrix and dispatch supported commands | `vego.commands.matrix(deviceId: id)` |
| `vego.events` | Historical canonical-event query | `vego.events.query(kind: 'alarm')` |
| `vego.vendors` | Vendor adapters and per-adapter catalog | `vego.vendors.catalog('tbit.v103_scooter.mqtt')` |
| `vego.products` | Product catalogue + docs | `vego.products.get('m131-scooter')` |
| `vego.geofences` | Shapes, live status, rule simulation | `vego.geofences.statusFor(id)` |
| `vego.ota` | Firmware images + OTA jobs | `vego.ota.list()` |
| `vego.otaCampaigns` | Wave rollout orchestration | `vego.otaCampaigns.start(id)` |
| `vego.maintenance` | Maintenance task ledger | `vego.maintenance.close(id)` |
| `vego.notifications` | Feed, ack, dismiss, unacked view | `vego.notifications.unacked()` |
| `vego.reports` | JSON and CSV report runs | `vego.reports.runJson('device-health')` |
| `vego.operators` | Operator invite / role management | `vego.operators.invite(...)` |
| `vego.tenants` | Tenant quotas and usage | `vego.tenants.patch(slug, patch)` |
| `vego.me` | Caller profile, audit, export/delete | `vego.me.dataExport()` |
| `vego.audit` | Admin-wide audit log | `vego.audit.list(limit: 100)` |
| `vego.simulators` | Headless device simulators (dev / staging) | `vego.simulators.spawn(...)` |
| `vego.health` | Liveness + readiness probes | `vego.health.healthz()` |
| `vego.status` | Subsystem + adapter status snapshot | `vego.status.get()` |
| `vego.admin` | API keys, webhooks, service-control endpoints | `vego.admin.apiKeys.create(...)` |

Operational endpoints that stay intentionally low-level (bulk device
actions, notification preferences, simulator scenario authoring,
webhook test/replay, API-key purge, canonical enum introspection) are
reachable through the escape hatch
`vego.request(method, path, query: …, body: …)`.

## Command compatibility

`Commands.*` builders cover every hardware-supported canonical command
in [`../contract-tests/command-matrix.json`](../contract-tests/command-matrix.json).
Use the live engine `/api/v1/vendors` and `/api/v1/canonical/schemas`
responses to decide which builders are valid for a selected adapter,
device kind, and transport. Builder availability does not bypass the
backend adapter `supports(...)` check.

TBIT V1.0.3 devices are exposed through `tbit.v103_scooter.mqtt`,
`tbit.v103_scooter.tcp_binary`, `tbit.v103_ebike.mqtt`, and
`tbit.v103_ebike.tcp_binary`. For TBIT MQTT, `get_status` is a telemetry
trigger; read `heartbeat`, `location`, `bms_info`, or the Device Twin for
the actual state.

## WebSocket streaming

For live screens, seed the state from REST and follow the digital-twin
stream:

```dart
final device = await vego.devices.get(deviceId);
final twin = await vego.devices.twin(device.id);
debugPrint(twin['reported'].toString());

final sub = vego.twinStream(deviceId: deviceId).listen((ev) {
  debugPrint(ev.deviceTwin.toString());
});
```

`device_twin.reported.patch` covers lights, locks, battery, charging,
signal, GPS, ride state, and alarms. It changes only after confirmed
physical telemetry reaches the engine.

```dart
await vego.devices.patchTwinDesired(
  deviceId,
  {'headlight': 'on'},
  ifMatch: latestTwinEtag,
);
```

Desired writes are optimistic-concurrency protected with `If-Match`;
they do not confirm physical state without a reported Twin patch.

```dart
final stream = vego.stream(const VegoStreamFilter(
  kinds: ['location', 'alarm', 'heartbeat'],
  deviceId: '8a3f1c20-…',          // optional
  initialBackoff: Duration(seconds: 1),
  maxAttempts: null,                 // null = reconnect forever
));

final sub = stream.listen((ev) {
  // ev.kind, ev.deviceId, ev.rawJson, ev.lat, ev.lng, ev.alarmType, ...
});

await sub.cancel();
```

The stream auto-reconnects with exponential backoff (1 s doubling up to
30 s cap) and replays the subscription filter on every reconnect. For
strict gap recovery, persist the last seen event timestamp/id in your
app and query `vego.events.query(...)` after reconnect.

On mobile, desktop, and Dart VM runtimes the stream authenticates with
the WebSocket `Authorization: Bearer` header. Flutter web cannot set
custom WebSocket headers; use same-origin cookie auth or a backend relay
for API-key streams.

## Webhook signature verification

If your Flutter app or server receives outbound webhook deliveries from the engine, the bundled timing-safe verifier handles the `X-Vego-Signature: t=…, v1=…` envelope:

```dart
import 'package:vego_iot/vego_iot.dart';

try {
  final event = await WebhookVerifier(secret: 'whsec_…').verify(
    signatureHeader: request.headers.value('x-vego-signature') ?? '',
    rawBody: await request.transform(utf8.decoder).join(),
  );
  // event['kind'], event['device_id'], …
} on WebhookVerificationException catch (e) {
  // e.code is 'missing' | 'stale' | 'bad_signature'
  request.response.statusCode = 401;
}
```

## Error handling

Every non-2xx response throws `VegoException` carrying the HTTP status, the engine's `detail` string, and the parsed body:

```dart
try {
  await vego.devices.get('does-not-exist');
} on VegoException catch (e) {
  debugPrint('${e.status}: ${e.detail}');
}
```

## Retry + pagination helpers

```dart
import 'package:vego_iot/vego_iot.dart';

final devices = await withRetry(
  () => vego.devices.list(),
  maxAttempts: 5,
  baseMs: 500,
  capMs: 30_000,
);

await for (final row in paginate(
  (cursor) => vego.request('GET', '/api/v1/admin/audit',
      query: {'cursor': cursor}),
)) {
  // ...
}
```

## Compatibility

| SDK version | Engine API version | Dart | Flutter |
| ----------- | ------------------ | ---- | ------- |
| `0.1.x`     | `/api/v1` (current) | `>=3.0.0 <4.0.0` | `>=3.10.0` |

SDK and engine version in lockstep — minor-version bumps land in the same release.

## License

Proprietary — © Vego Group. Use within Vego products and licensed integrations.
