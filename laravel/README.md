# vego/iot-laravel

Laravel package for the Vego IoT Engine — service provider, facade, config publishing, queue jobs, and a broadcast bridge over the [`vego/iot-sdk`](../php) PHP SDK.

![license](https://img.shields.io/badge/license-proprietary-blue)
![laravel](https://img.shields.io/badge/laravel-10%20%7C%2011%20%7C%2012-ff2d20)

PHP 8.1+; Laravel 10, 11, or 12.

## Installation

Supported install today: pin the public SDK repo tag and point Composer
at the checked-out PHP and Laravel package paths:

```bash
git clone --branch sdks-v0.2.0 --depth 1 https://github.com/mahmoudps/vego-sdks.git
```

```json
{
  "repositories": [
    { "type": "path", "url": "../vego-sdks/php" },
    { "type": "path", "url": "../vego-sdks/laravel" }
  ],
  "require": {
    "vego/iot-sdk": "*",
    "vego/iot-laravel": "*"
  }
}
```

```bash
composer update vego/iot-sdk vego/iot-laravel
php artisan vendor:publish --tag=vego-iot-config
```

Future registry command, after Packagist publication and clean smoke
install are confirmed:

```bash
composer require vego/iot-laravel
php artisan vendor:publish --tag=vego-iot-config
```

The service provider auto-registers via Laravel's package discovery — no manual `config/app.php` edits needed.

Then configure `.env`:

```dotenv
VEGO_IOT_BASE_URL=https://app.iot.vego.sa
# Service-to-service — pre-issued operator JWT:
VEGO_IOT_TOKEN=eyJhbGciOi…
# Or a long-lived API key (recommended for production):
VEGO_IOT_API_KEY=vego_iot_…
```

`config/vego-iot.php` (published above):

```php
return [
    'base_url' => env('VEGO_IOT_BASE_URL', 'https://app.iot.vego.sa'),
    'token'    => env('VEGO_IOT_TOKEN'),
    'api_key'  => env('VEGO_IOT_API_KEY'),
    'timeout'  => env('VEGO_IOT_TIMEOUT', 15),
    'broadcast' => [
        'enabled' => env('VEGO_IOT_BROADCAST', false),
        'channel' => env('VEGO_IOT_BROADCAST_CHANNEL', 'vego.events'),
        'kinds'   => null,        // null = re-fan everything
    ],
];
```

## Quickstart

Use the facade or constructor injection — either resolves the same singleton-bound `VegoClient`:

```php
use Vego;
use Vego\Iot\VegoClient;

class FleetController
{
    public function unlock(string $id, VegoClient $vego)
    {
        return $vego->commands()->unlock($id, userId: auth()->id());
    }

    public function alarms(): array
    {
        return Vego::events()->query([
            'kind'  => 'alarm',
            'since' => now()->subDay()->toIso8601String(),
            'limit' => 200,
        ]);
    }
}
```

## Authentication

Two interchangeable credential shapes — set whichever fits your deployment. The service provider prefers `VEGO_IOT_API_KEY` when both are present.

| Credential | Source | Best for |
| ---------- | ------ | -------- |
| Operator JWT | `Vego::auth()->login()` or `VEGO_IOT_TOKEN` | Short tasks, interactive flows |
| API key (`vego_iot_…`) | Mint in Settings → API keys | Service-to-service, daemons |

## Resources

The facade re-exports every PHP SDK resource — see [`vego/iot-sdk`](../php) for the full method catalog.

| Resource | Description | Example |
| -------- | ----------- | ------- |
| `Vego::auth()` | Login flow and session inspection | `Vego::auth()->login($email, $pw)` |
| `Vego::devices()` | Fleet inventory and per-device sessions | `Vego::devices()->list(['vendor' => 'tbit'])` |
| `Vego::commands()` | Read the strict command matrix and dispatch supported commands | `Vego::commands()->matrix(deviceId: $id)` |
| `Vego::events()` | Historical canonical-event query | `Vego::events()->query(['kind' => 'alarm'])` |
| `Vego::vendors()` | Vendor adapters and per-adapter catalog | `Vego::vendors()->catalog('tbit.v103_scooter.mqtt')` |
| `Vego::products()` | Product catalogue + docs | `Vego::products()->get('m131-scooter')` |
| `Vego::geofences()` | Shapes, live status, rule simulation | `Vego::geofences()->statusFor($id)` |
| `Vego::ota()` | Firmware images + OTA jobs | `Vego::ota()->list()` |
| `Vego::otaCampaigns()` | Wave rollout orchestration | `Vego::otaCampaigns()->start($id)` |
| `Vego::maintenance()` | Maintenance task ledger | `Vego::maintenance()->close($id)` |
| `Vego::notifications()` | Feed, ack, dismiss, unacked view | `Vego::notifications()->unacked()` |
| `Vego::reports()` | JSON and CSV report runs | `Vego::reports()->runJson('device-health')` |
| `Vego::operators()` | Operator invite / role management | `Vego::operators()->invite([...])` |
| `Vego::tenants()` | Tenant quotas and usage | `Vego::tenants()->patch($slug, $patch)` |
| `Vego::me()` | Caller profile, audit, export/delete | `Vego::me()->dataExport()` |
| `Vego::audit()` | Admin-wide audit log | `Vego::audit()->list(['limit' => 100])` |
| `Vego::simulators()` | Headless device simulators (dev / staging) | `Vego::simulators()->spawn(...)` |
| `Vego::admin()` | API keys, webhooks, service-control endpoints | `Vego::admin()->apiKeys()->create(...)` |

`Vego::commands()` mirrors the PHP SDK shorthand helpers for every
hardware-supported canonical command in
[`../contract-tests/command-matrix.json`](../contract-tests/command-matrix.json).
Resolve per-device support from `/api/v1/vendors` and
`/api/v1/canonical/schemas`; helper availability is not permission to
run a command on every adapter or transport.

TBIT V1.0.3 devices are exposed through `tbit.v103_scooter.mqtt`,
`tbit.v103_scooter.tcp_binary`, `tbit.v103_ebike.mqtt`, and
`tbit.v103_ebike.tcp_binary`. For TBIT MQTT, `get_status` is a telemetry
trigger; read `heartbeat`, `location`, `bms_info`, or the Device Twin for
the actual state.

## Artisan commands

```bash
# Dispatch a canonical command by device UUID or IMEI.
# The command checks the engine command matrix before dispatching.
php artisan vego:dispatch 8a3f1c20-… unlock --param=user_id=42
php artisan vego:dispatch 862499071460100 voice_prompt --param=voice_id=welcome
php artisan vego:dispatch OMNI_M131_UUID set_led --param=head_light=on --param=rear_light=off
php artisan vego:dispatch 8a3f-… lock --transport=mqtt

# TBIT-only parameter-bag write.
php artisan vego:dispatch 8a3f-… set_param --param=values=PULSE=120,MAXECUSPEED=25

# Only for break-glass replay when a server-side check already proved support.
php artisan vego:dispatch 8a3f-… lock --skip-matrix-check

# Stream events into Laravel — fires `vego.iot.<kind>` events
php artisan vego:listen
php artisan vego:listen --kinds=device_twin.reported.patch --device=8a3f-…
php artisan vego:listen --dns=1.1.1.1

# Mint / inspect API keys
php artisan vego:api-key create --name=mobile-app --role=read-only

# Engine health snapshot
php artisan vego:status
```

Exit codes are non-zero on any 4xx/5xx so the commands slot cleanly into shell pipelines, cron, and incident-response scripts.

## WebSocket streaming → Laravel events + broadcasting

Every frame received by `vego:listen` fires a Laravel event named `vego.iot.<kind>`:

`vego:listen` sends the configured JWT/API key in the WebSocket `Authorization: Bearer` header. It never appends credentials to the URL. On Windows hosts where ReactPHP cannot discover system DNS, set `VEGO_IOT_WS_DNS` or pass `--dns=<resolver-ip>`.

```php
Event::listen('vego.iot.alarm', function (array $ev) {
    Mail::to(config('app.oncall_email'))->send(new AlarmMail($ev));
});

Event::listen('vego.iot.location', function (array $ev) {
    Redis::geoadd('fleet:positions', $ev['lng'], $ev['lat'], $ev['device_id']);
});

Event::listen('vego.iot.device_twin.reported.patch', function (array $ev) {
    Cache::put('vego:device-twin:' . $ev['device_id'], $ev['device_twin'], now()->addMinutes(10));
});
```

Use `Vego::devices()->twin($id)` as the initial state and then subscribe
to `device_twin.reported.patch` to keep local caches, broadcasts, and
browser clients aligned with physical telemetry. This is the same
projection the Vego panel uses for lights, locks, battery, charging,
signal, GPS, ride state, and alarms.

```php
Vego::devices()->patchTwinDesired($deviceId, ['headlight' => 'on'], $latestTwinEtag);
```

Desired writes are optimistic-concurrency protected with `If-Match`;
they do not confirm physical state without a reported Twin patch.

Set `VEGO_IOT_BROADCAST=true` to re-fan each event on the `vego.events` channel via your configured broadcaster (Reverb, Pusher, Soketi):

```js
// resources/js/echo.js
Echo.channel('vego.events').listen('.vego.iot.location', (ev) => {
    map.moveMarker(ev.device_id, ev.lat, ev.lng);
});
```

## Webhook signature verification

The engine signs outbound webhook deliveries with HMAC-SHA256. When
`VEGO_IOT_WEBHOOK_SECRET` is configured, the package registers the
configured webhook route and prepends signature verification middleware.
Successful deliveries dispatch Laravel events for application listeners:

```php
Event::listen('vego.iot.command_ack', function (array $ev) {
    CommandAckJob::dispatch($ev);
});

Event::listen(\Vego\Iot\Laravel\Events\DeviceEvent::class, function ($event) {
    if ($event->kind === 'device_twin.reported.patch') {
        LiveTwinJob::dispatch($event->deviceId(), $event->deviceTwin());
    }
});
```

## Error handling

```php
use Vego\Iot\VegoException;

try {
    Vego::devices()->get('does-not-exist');
} catch (VegoException $e) {
    report($e);
    abort($e->status, $e->detail);
}
```

## Retry + pagination helpers

The package re-exports the PHP SDK helpers `Vego\Iot\Helpers\Retry::withRetry()` and `Vego\Iot\Helpers\Paginate::paginate()`. Both compose naturally with Laravel's queue worker for long-running jobs.

## Running `vego:listen` under supervisor

`/etc/supervisor/conf.d/vego-listen.conf`:

```ini
[program:vego-listen]
command=php /var/www/your-app/artisan vego:listen --kinds=location,alarm,command_ack
directory=/var/www/your-app
user=www-data
autostart=true
autorestart=true
stopwaitsecs=3600
stdout_logfile=/var/log/supervisor/vego-listen.log
```

`vego:listen` handles SIGTERM/SIGINT cleanly so supervisor restarts don't leak WebSocket connections.

## Compatibility

| SDK version | Engine API version | PHP | Laravel |
| ----------- | ------------------ | --- | ------- |
| `0.1.x`     | `/api/v1` (current) | `^8.1` | `^10.0 \| ^11.0 \| ^12.0` |

## License

Proprietary — © Vego Group. Use within Vego products and licensed integrations.
