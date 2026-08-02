# vego/iot-sdk (PHP)

Official PHP SDK for the Vego IoT Engine — a typed REST + WebSocket client for fleet, telematics, and lock-management workflows.

![license](https://img.shields.io/badge/license-proprietary-blue)
![php](https://img.shields.io/badge/php-%E2%89%A58.1-777bb4)

Universal across vendor adapters (Omni TCP/MQTT/BLE, TBIT TCP_BINARY/MQTT, future plug-ins). PHP 8.1+. Built on Guzzle for REST; WebSocket streaming uses the optional `ratchet/pawl` dependency.

## Installation

Supported install today: pin the public SDK repo tag and point Composer
at the checked-out package path:

```bash
git clone --branch sdks-v0.2.0 --depth 1 https://github.com/mahmoudps/vego-sdks.git
```

```json
{
  "repositories": [
    { "type": "path", "url": "../vego-sdks/php" }
  ],
  "require": {
    "vego/iot-sdk": "*"
  }
}
```

Future registry command, after Packagist publication and clean smoke
install are confirmed:

```bash
composer require vego/iot-sdk
```

Optional — enable the streaming client:

```bash
composer require ratchet/pawl
```

## Quickstart

```php
<?php
use Vego\Iot\VegoClient;

$vego = new VegoClient(['base_url' => 'https://app.iot.vego.sa']);
$vego->auth()->login('admin@vego.sa', getenv('VEGO_PASSWORD'));

$devices = $vego->devices()->list(['vendor' => 'tbit']);
$matrix = $vego->commands()->matrix(deviceId: $devices[0]['id']);
if (!$vego->commands()->supportsCommand($matrix['data'], 'unlock')) {
    throw new RuntimeException('unlock is not supported by this product/adapter');
}
$vego->commands()->dispatch($devices[0]['id'], ['name' => 'unlock'], 'mqtt');

$alarms = $vego->events()->query([
    'kind' => 'alarm',
    'since' => '2026-05-01T00:00:00Z',
    'limit' => 50,
]);
```

## Authentication

Two interchangeable credential shapes — the SDK passes either as `Authorization: Bearer <token>`.

```php
// Operator JWT — short-lived, exchanged at login.
$vego->auth()->login('admin@vego.sa', $password);

// Long-lived API key (starts with `vego_iot_…`).
$vego = new VegoClient([
    'base_url' => 'https://app.iot.vego.sa',
    'api_key'  => getenv('VEGO_API_KEY'),
]);
```

Call `$vego->auth()->logout()` to clear the in-memory token.

## Resources

| Resource | Description | Example |
| -------- | ----------- | ------- |
| `auth()` | Login flow and session inspection | `$vego->auth()->login($email, $pw)` |
| `devices()` | Fleet inventory and per-device sessions | `$vego->devices()->list(['vendor' => 'tbit'])` |
| `commands()` | Read the strict command matrix and dispatch supported commands | `$vego->commands()->matrix(deviceId: $id)` |
| `events()` | Historical canonical-event query | `$vego->events()->query(['kind' => 'alarm'])` |
| `vendors()` | Vendor adapters and per-adapter catalog | `$vego->vendors()->catalog('tbit.v103_scooter.mqtt')` |
| `products()` | Product catalogue + docs | `$vego->products()->get('m131-scooter')` |
| `geofences()` | Shapes, live status, rule simulation | `$vego->geofences()->statusFor($id)` |
| `ota()` | Firmware images + OTA jobs | `$vego->ota()->list()` |
| `otaCampaigns()` | Wave rollout orchestration | `$vego->otaCampaigns()->start($id)` |
| `maintenance()` | Maintenance task ledger | `$vego->maintenance()->close($id)` |
| `notifications()` | Feed, ack, dismiss, unacked view | `$vego->notifications()->unacked()` |
| `reports()` | JSON and CSV report runs | `$vego->reports()->runJson('device-health')` |
| `operators()` | Operator invite / role management | `$vego->operators()->invite([...])` |
| `tenants()` | Tenant quotas and usage | `$vego->tenants()->patch($slug, $patch)` |
| `me()` | Caller profile, audit, export/delete | `$vego->me()->dataExport()` |
| `audit()` | Admin-wide audit log | `$vego->audit()->list(['limit' => 100])` |
| `simulators()` | Headless device simulators (dev / staging) | `$vego->simulators()->spawn([...])` |
| `health()` | Liveness + readiness probes | `$vego->health()->healthz()` |
| `status()` | Subsystem + adapter status snapshot | `$vego->status()->get()` |
| `admin()` | API keys, webhooks, service-control endpoints | `$vego->admin()->apiKeys()->create(...)` |

Operational endpoints that stay intentionally low-level (bulk device
actions, notification preferences, simulator scenario authoring,
webhook test/replay, API-key purge, canonical enum introspection) are
reachable through the escape hatch:

```php
$rows = $vego->request('GET', '/api/v1/admin/audit', [
    'query' => ['since' => '2026-05-01T00:00:00Z'],
]);
```

## Command compatibility

`commands()` includes shorthand helpers for every hardware-supported
canonical command in
[`../contract-tests/command-matrix.json`](../contract-tests/command-matrix.json).
Use the live engine `/api/v1/vendors` and `/api/v1/canonical/schemas`
responses to decide which helpers are valid for a selected adapter,
device kind, and transport. Helper availability does not bypass the
backend adapter `supports(...)` check.

TBIT V1.0.3 devices are exposed through `tbit.v103_scooter.mqtt`,
`tbit.v103_scooter.tcp_binary`, `tbit.v103_ebike.mqtt`, and
`tbit.v103_ebike.tcp_binary`. For TBIT MQTT, `get_status` is a telemetry
trigger; read `heartbeat`, `location`, `bms_info`, or the Device Twin for
the actual state.

## WebSocket streaming

```php
use Vego\Iot\{VegoClient, Stream};

$vego = new VegoClient(['base_url' => 'https://app.iot.vego.sa']);
$vego->auth()->login('admin@vego.sa', $password);

$device = $vego->devices()->get($deviceId);
print_r($vego->devices()->twin($device['id']));

$live = Stream::twin($vego, ['device_id' => $deviceId]);
$live->on(fn (array $ev) => print_r($ev['device_twin'] ?? []));
$live->run();
```

`device_twin.reported.patch` is the durable reported-state stream for
lights, locks, battery, charging, signal, GPS, ride state, and alarms.
It changes only after physical telemetry reaches the engine.

```php
$vego->devices()->patchTwinDesired($deviceId, ['headlight' => 'on'], $latestTwinEtag);
```

Desired writes are optimistic-concurrency protected with `If-Match`;
they do not confirm physical state without a reported Twin patch.

Raw event streams remain available when you need individual events:

```php
$vego = new VegoClient(['base_url' => 'https://app.iot.vego.sa']);
$vego->auth()->login('admin@vego.sa', $password);

$stream = new Stream($vego, [
    'kinds' => ['location', 'alarm', 'command_ack'],
    'backoff_ms' => 1_000,
    // Optional: set on Windows hosts when ReactPHP cannot discover DNS.
    'dns' => '1.1.1.1',
]);

$stream->on(function (array $ev): void {
    match ($ev['kind']) {
        'location' => printf("[loc] %s -> %.5f, %.5f\n",
                       $ev['device_id'], $ev['lat'], $ev['lng']),
        'alarm'    => error_log("[alarm] {$ev['alarm_type']} on {$ev['device_id']}"),
        default    => null,
    };
});

pcntl_signal(SIGTERM, fn () => $stream->close());
$stream->run();
```

The stream auto-reconnects with exponential backoff (1 s doubling up to 30 s cap) and replays the subscription filter on every reconnect. The stream authenticates through the WebSocket `Authorization: Bearer` header; it does not place tokens in the URL.

## Webhook signature verification

The engine signs outbound webhook deliveries with HMAC-SHA256 over a timestamped envelope. The bundled verifier is timing-safe:

```php
use Vego\Iot\Helpers\Webhook;
use Vego\Iot\Helpers\WebhookVerificationException;

try {
    $event = Webhook::verify(
        getallheaders(),
        file_get_contents('php://input') ?: '',
        getenv('VEGO_WEBHOOK_SECRET'),
    );
    // $event['kind'], $event['device_id'], …
} catch (WebhookVerificationException $e) {
    http_response_code(401);
    error_log("webhook verify failed: {$e->reason}");
}
```

## Error handling

Every non-2xx response raises `VegoException` carrying the HTTP status, the engine's `detail` string, and the decoded body:

```php
use Vego\Iot\VegoException;

try {
    $vego->devices()->get('does-not-exist');
} catch (VegoException $e) {
    error_log("API error {$e->status}: {$e->detail}");
}
```

## Retry + pagination helpers

```php
use Vego\Iot\Helpers\Retry;
use Vego\Iot\Helpers\Paginate;

$devices = Retry::withRetry(fn () => $vego->devices()->list(), [
    'max_attempts' => 5,
    'base_ms' => 500,
    'cap_ms' => 30_000,
]);

foreach (Paginate::paginate(fn (?string $cursor) =>
    $vego->request('GET', '/api/v1/admin/audit', ['query' => ['cursor' => $cursor]])
) as $row) {
    // ...
}
```

## Compatibility

| SDK version | Engine API version | PHP | Composer |
| ----------- | ------------------ | --- | -------- |
| `0.1.x`     | `/api/v1` (current) | `^8.1` | `^2.0` |

SDK and engine version in lockstep — minor-version bumps land in the same release.

## License

Proprietary — © Vego Group. Use within Vego products and licensed integrations.
