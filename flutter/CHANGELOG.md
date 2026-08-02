# Changelog

All notable changes to the `vego_iot` Flutter / Dart SDK are documented here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and
the SDK adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## 0.2.0 - 2026-08-02

### Changed
- Lockstep release with sister SDKs that add YHZN cabinet/charger command
  helpers. Flutter dispatch continues via `commands.dispatch` / typed helpers
  already present; pin install examples to `sdks-v0.2.0`.

## 0.1.8 - 2026-06-26

### Added
- `Device` model now exposes the engine's online/status projection:
  `online`, `status`, `statusReason`, `statusCheckedAt`, `statusAgeSeconds`,
  and `onlineWindowSeconds` (all optional, backwards-compatible).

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
  public SDK tag, while pub.dev remains a future registry target until
  publication and smoke checks pass.

## 0.1.5 - 2026-05-19

### Changed
- Restore lockstep version metadata across `VERSION`, package manifests,
  archive links, and the Python runtime `__version__`.

## 0.1.4 - 2026-05-19

### Added
- Add `Commands.*` builders for the full hardware-supported canonical
  command matrix shared with Omni and TBIT adapters.
- Add contract coverage against `contract-tests/command-matrix.json` so
  future SDK releases fail if a supported hardware command lacks a Dart
  builder.

### Changed
- Pin the public git install example to `sdks-v0.1.4`.

## 0.1.3 - 2026-05-13

### Added
- Add `Device.deviceTwin`, `VegoEvent.deviceTwin`, and
  `DevicesResource.twin()`.
- Add `VegoClient.twinStream()` for the canonical
  `device_twin.reported.patch` WebSocket feed.

### Changed
- Pin the public git install example to `sdks-v0.1.3`.

## 0.1.2 - 2026-05-13

### Changed
- Pin the public git install example to `sdks-v0.1.2`.
- Align package metadata with the lockstep SDK release manifest.

## 0.1.1 — 2026-05-13

### Changed
- Pin the public git install example to `sdks-v0.1.1`.
- Align package metadata with the lockstep SDK release manifest.

## 0.1.0 — 2026-05-12

Initial public release.

### Added
- `VegoClient` REST client targeting the Vego IoT engine at the configured
  `baseUrl`.
- Resource namespaces: `auth`, `devices`, `commands`, `events`, `ota`,
  `otaCampaigns`, `products`, `me`, `audit`, `notifications`, `operators`,
  `tenants`, `reports`, `maintenance`, `geofences`.
- WebSocket streaming over `/ws` with reconnect + filter helpers.
- HMAC-SHA256 webhook signature verification with constant-time comparison.
- Pagination + retry helpers for long-running tasks.
- Canonical typed models for `Device`, `Event`, `Command`, `OtaCampaign`,
  `Webhook`, `Geofence`, `ApiKey`, `Tenant`, `Operator`, and `Report`.
