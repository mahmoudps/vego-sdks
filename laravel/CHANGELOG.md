# Changelog

All notable changes to the `vego/iot-laravel` package are documented here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and
the package adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## 0.2.0 - 2026-08-02

### Changed
- Path-require pin for `vego/iot-sdk` bumped to `0.2.0` (YHZN cabinet/charger
  helpers: `cabinetOpenSlot`, `cabinetEnableSlot`, `chargerStart`, and siblings).
- Install examples pin the public archive tag `sdks-v0.2.0`.

## 0.1.8 - 2026-06-26

### Added
- Pass-through Device array now carries the engine's online/status projection
  (`online`, `status`, `status_reason`, `status_checked_at`,
  `status_age_seconds`, `online_window_seconds`). No typed-model change — PHP
  models Device as `array<string,mixed>`.

## 0.1.7 - 2026-06-25

### Added
- Adopt the strict command matrix for canonical command dispatch.
- Expand command helper coverage for Omni and TBIT adapters.

### Fixed
- Send the canonical `prefer_transport` field on dispatch (was incorrectly
  sent as `transport`).

## 0.1.6 - 2026-05-24

### Changed
- Clarify that the supported pre-launch install source is the immutable
  public SDK tag, while Packagist remains a future registry target until
  publication and smoke checks pass.

## 0.1.5 - 2026-05-19

### Changed
- Restore lockstep version metadata across `VERSION`, package manifests,
  archive links, and the Python runtime `__version__`.

## 0.1.4 - 2026-05-19

### Added
- Inherit the PHP SDK full hardware-supported canonical command helper
  coverage for Omni and TBIT adapters.
- Add contract coverage against `contract-tests/command-matrix.json` so
  future lockstep SDK releases fail if a supported hardware command lacks
  a PHP helper.

### Changed
- Pin the pre-launch path install example to `sdks-v0.1.4`.

## 0.1.3 - 2026-05-13

### Added
- Dispatch `DeviceEvent` for `device_twin.reported.patch` webhook
  deliveries.
- Add `DeviceEvent::deviceTwin()` for reading the durable Device Twin
  projection used by REST, WebSocket, webhooks, and the Vego operator panel.

### Changed
- Pin the pre-launch path install example to `sdks-v0.1.3`.

## 0.1.2 - 2026-05-13

### Changed
- Pin the pre-launch path install example to `sdks-v0.1.2`.
- Align Composer metadata with the lockstep SDK release manifest.

## 0.1.1 — 2026-05-13

### Changed
- Pin the pre-launch path install example to `sdks-v0.1.1`.
- Align Composer metadata with the lockstep SDK release manifest.

## 0.1.0 — 2026-05-12

Initial public release.

### Added
- `VegoIotServiceProvider` with Laravel package auto-discovery — binds
  `Vego\Iot\VegoClient` as a singleton from `config/vego-iot.php`,
  publishes the config under the `vego-iot-config` tag, and registers
  the inbound webhook route.
- `Vego\Iot\Laravel\Facades\Vego` facade re-exporting every PHP SDK
  resource (`auth`, `devices`, `commands`, `events`, `vendors`, `ota`,
  `simulators`, `admin`, `status`, `health`).
- Webhook receiver: `VegoWebhookController` + `VerifyVegoSignature`
  middleware. Validates the `X-Vego-Signature` HMAC against the configured
  shared secret and dispatches `VegoIotEvent` (always) plus `DeviceEvent`
  (when `kind` starts with `device.`) into the Laravel event bus. Returns
  401 on bad signatures, 400 on malformed bodies, 204 on success.
- `VegoIotEvent` base class implementing `ShouldBroadcastNow` — when
  `vego-iot.broadcast.enabled` is true, every webhook is re-fanned on the
  configured channel via Reverb / Pusher / Soketi.
- Artisan commands:
  - `vego-iot:ping` — health-check smoke test with round-trip latency.
  - `vego:dispatch` — send canonical commands by device UUID or IMEI.
  - `vego:listen` — long-running WebSocket subscriber that fires
    `vego.iot.<kind>` Laravel events for every frame.
  - `vego:api-key` — mint, list, revoke API keys.
  - `vego:status` — engine subsystem status snapshot.
- Configuration knobs in `config/vego-iot.php` covering REST credentials,
  HTTP timeout, broadcast bridge, and webhook receiver (path, secret,
  tolerance, middleware stack).
