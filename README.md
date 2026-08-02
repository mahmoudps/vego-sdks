# Vego IoT SDKs

Official client libraries for the **Vego IoT Engine** — a universal, vendor-agnostic IoT control plane covering Omni (MQTT + TCP + BLE), TBIT (`tcp_binary` + MQTT), and YHZN cabinets/chargers (`HTTP_CLOUD` + remote MQTT ingest), with plug-in slots for any future vendor.

Typed helpers include scooter commands plus YHZN `cabinetOpenSlot` /
`chargerStart` (and siblings). Always check `/api/v1/command-matrix` before
dispatching.

Every SDK speaks the same wire contract: REST over HTTPS at
`/api/v1/*`, streaming over WSS at `/ws`, signed outbound webhooks, and
OpenAPI 3.1 docs at `/api/v1/openapi.json`. Authentication is
JWT-bearer plus long-lived API keys (`vego_iot_...`) — both ride
`Authorization: Bearer`. Tokens are never placed in WebSocket URLs.

## Current release

| Field | Value |
| ----- | ----- |
| SDK version | `0.2.0` |
| Release tag | `sdks-v0.2.0` |
| ZIP archive | <https://github.com/mahmoudps/vego-sdks/archive/refs/tags/sdks-v0.2.0.zip> |
| tar.gz archive | <https://github.com/mahmoudps/vego-sdks/archive/refs/tags/sdks-v0.2.0.tar.gz> |
| Machine manifest | [`sdk-manifest.json`](./sdk-manifest.json) |

Production integrations should pin a release tag. Tracking `main` is
reserved for local development against the latest mirror.

## Supported install source today

The public SDK repository and immutable release archives are the
supported distribution source for `0.2.0`. Public registries are release
targets, but they are not a supported install source until each package
exists in its registry and a smoke install passes from a clean machine.

## Available SDKs

| Language / framework | Package | Supported install today | Future registry command | Docs |
| -------------------- | ------- | ----------------------- | ----------------------- | ---- |
| TypeScript / JavaScript | `@vego/iot-sdk` | `npm install https://github.com/mahmoudps/vego-sdks/archive/refs/tags/sdks-v0.2.0.tar.gz` | `npm install @vego/iot-sdk` | [`./npm`](./npm) |
| Python 3.10+ | `vego-iot-sdk` | `pip install "git+https://github.com/mahmoudps/vego-sdks@sdks-v0.2.0#subdirectory=python"` | `pip install vego-iot-sdk` | [`./python`](./python) |
| PHP 8.1+ | `vego/iot-sdk` | Composer path repository from the `sdks-v0.2.0` checkout | `composer require vego/iot-sdk` | [`./php`](./php) |
| Laravel 10 / 11 / 12 | `vego/iot-laravel` | Composer path repositories from the `sdks-v0.2.0` checkout | `composer require vego/iot-laravel` | [`./laravel`](./laravel) |
| Flutter / Dart 3+ | `vego_iot` | Git dependency on `mahmoudps/vego-sdks`, ref `sdks-v0.2.0`, path `flutter` | `flutter pub add vego_iot` | [`./flutter`](./flutter) |

## Common quickstart

Every SDK exposes the same building blocks; client code reads almost identically across stacks.

```text
client.auth.login(email, password)            -> session
client.devices.list({ vendor: "tbit" })       -> Device[]
client.commands.dispatch(deviceId, command)   -> CommandAck
client.events.query({ kind, since, until })   -> Event[]
client.vendors.catalog("tbit.v103_scooter.mqtt")
                                                -> VendorCatalog
client.stream({ kinds: ["location"] })        -> AsyncIterable<Event>
client.devices.twin(deviceId)                 -> DeviceTwin
client.devices.patchTwinDesired(deviceId, patch, { ifMatch })
                                                -> DeviceTwin desired write
client.twinStream()                           -> device_twin.reported.patch
```

For live dashboards, mobile clients, and partner integrations, seed the
current state from `GET /devices/{id}/twin` and then listen to
`device_twin.reported.patch`. The Device Twin is the current-state
source of truth used by the operator panel for reported lights, locks,
battery, charging, signal, GPS, ride state, and alarms across all
supported device adapters. Command success is not implied by request or
ack frames; integrations should wait for the reported twin patch when
physical confirmation matters.

TBIT V1.0.3 is exposed as both `tcp_binary` and `mqtt` product adapters
(`tbit.v103_scooter.*`, `tbit.v103_ebike.*`). `get_status` on TBIT MQTT
is a telemetry trigger: the dispatch response can be successful while the
actual status arrives later through `heartbeat`, `location`, `bms_info`,
or `device_twin.reported.patch`.

## Command compatibility

The SDKs expose helpers for every canonical command that has at least one
hardware adapter in the engine, currently tracked by
[`contract-tests/command-matrix.json`](./contract-tests/command-matrix.json).
That release matrix is generated from the engine command SSOT and adapter
`supports(...)` contracts; it is a coverage gate, not a permission system.

Per-device command availability must still be resolved from the live
engine through `/api/v1/vendors` and `/api/v1/canonical/schemas`. A helper
being present only means the wire shape is canonical and typo-safe. It
does not mean an Omni, TBIT, TCP, MQTT, BLE, scooter, ebike, battery, or
lock adapter supports that command for the selected device.

Applications must keep dangerous commands such as `set_network`,
`power_off`, `reboot`, `iot_cfg_reset`, `transparent`, `ota_start`,
`force_unlock`, and `geofence_acc` behind their own authorization,
confirmation, audit, and physical-verification policy.

Pick a stack-specific quickstart:

- TypeScript / Node → [`./npm`](./npm)
- PHP (Slim, Symfony, vanilla) → [`./php`](./php)
- Laravel monolith → [`./laravel`](./laravel)
- Flutter / mobile → [`./flutter`](./flutter)
- Python → [`./python`](./python)

## Authentication

The engine accepts two interchangeable credential shapes on every endpoint:

- **Operator JWT** — short-lived, exchanged via `auth.login(email, password)`. Best for interactive flows.
- **API key** — long-lived bearer token starting with `vego_iot_…`, minted in Settings → API keys with a curated scope bundle. Best for service-to-service integrations.

Both ride `Authorization: Bearer <token>` for REST and programmatic
WebSocket clients. Same-origin browser clients can use the secure
session cookie created by the Vego SPA login flow. The engine
discriminates API keys by the `vego_iot_` prefix.

## Versioning policy

- **Semver** — `MAJOR.MINOR.PATCH`. Breaking changes bump MAJOR; new resource methods bump MINOR; bug fixes bump PATCH.
- **Lockstep release** — every published SDK ships the same version on the same day. Mixed-version installs are unsupported; pin to a release tag.
- **API stability** — once a method lands in a released SDK it cannot be removed without a MAJOR bump. Internal helpers may shift between minors.

## Compatibility

| SDK version | Engine API version | Notes |
| ----------- | ------------------ | ----- |
| `0.1.x`     | `/api/v1` (current) | Initial public preview — covers all documented endpoints. |

The engine ships forward-compatible API responses; older SDKs continue to work against newer engines, only missing access to newly-added resource methods.

## Webhook signature verification

Outbound webhook deliveries carry an `X-Vego-Signature: t=<unix>, v1=<hex>` header — HMAC-SHA256 over `"<unix>.<raw_body>"`. Every SDK ships a timing-safe verifier; the engine emits the same signature shape across all stacks so configuration is consistent.

## License

Proprietary — © Vego Group. Use within Vego products and licensed integrations.

## Links

- Engine + OpenAPI docs: `https://app.iot.vego.sa/docs`
- SDK download/versioning guide: `https://app.iot.vego.sa/docs/sdks/downloads`
- Issue tracker (public SDKs): [`github.com/mahmoudps/vego-sdks/issues`](https://github.com/mahmoudps/vego-sdks/issues)
