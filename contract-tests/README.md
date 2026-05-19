# Vego IoT SDK Contract Test Suite

This directory holds **two layered** contract-test surfaces for every
first-party SDK (TypeScript, PHP, Flutter, Python):

1. **Live-engine connection probes** (`connection-*.{mjs,php,dart,py}`) —
   slice-16 addition. Each script instantiates the SDK against a *live*
   engine (URL via `VEGO_BASE_URL`, auth via `VEGO_API_KEY`) and exercises
   a representative read endpoint. Use these to gate a deploy on the
   "freshly-built SDK still works against the freshly-deployed engine"
   invariant. CI: `.github/workflows/sdk-contract-tests.yml`. As of
   slice-17 the Python SDK now ships as a published package
   (`vego-iot-sdk`), so `connection-python.py` is fully wired — it
   imports the SDK from `sdks/python/src/vego_iot_sdk/` (or the
   installed copy) and exercises `client.devices.list_async(limit=1)`
   end-to-end, no longer falling through the "skipped — package
   missing" path that slice-16 documented as the expected default.
2. **JSON case-driven mock-server runners** (`mock-server.py`, `cases/*.json`,
   `runners/run_*.{mjs,sh,py,dart}`) — pre-existing slice-11 work. These
   exercise the SDK against a faithful FastAPI mock so every wire-level
   behaviour (auth flow, idempotency replay, SSE termination, HMAC
   signing, etc.) is asserted identically across all four SDKs. CI:
   `.github/workflows/sdk-contract.yml`.

Reference: RFC-VEGO-IOT-001 §15.5.

---

## 1. Live-engine connection probes

### What this is + why

A minimal "the SDK can reach the engine and parse one read endpoint"
check, run per language. They're intentionally tiny — not a substitute
for the JSON case suite. They catch the deploy-skew failure mode where
an SDK has been regenerated from a newer OpenAPI than the engine
actually serves (or vice versa).

Each script does the same three things:

1. **Locate the SDK package** for its language. If absent or unbuilt,
   print a `skipping` warning to stderr and `exit 0` — these tests do
   not block CI just because a language is not yet published.
2. **Probe `/api/v1/healthz`** via the SDK's health resource.
3. **Read one resource** (`client.devices.list({limit: 1})`) and assert
   the response is either a list or a `{data, meta}` wrapper. Optionally
   fetch one device by id when `VEGO_DEVICE_ID` is set.

### Required env vars

| Var               | Required | Default                  | Notes                                                              |
| ----------------- | -------- | ------------------------ | ------------------------------------------------------------------ |
| `VEGO_BASE_URL`   | no       | `http://localhost:8000`  | Engine origin. Strip any trailing `/`. Prod is `https://app.iot.vego.sa`. |
| `VEGO_API_KEY`    | **yes**  | —                        | Long-lived `vego_iot_…` API key. Tokens are minted in **Settings → API keys** or seeded by `scripts/seed_demo_data.py`. |
| `VEGO_DEVICE_ID`  | no       | (skip)                   | If set, the script also calls `devices.get(id)` and asserts the response has an `id` field. |

### How to run locally

```bash
# Bring the engine up (or point at a remote one)
docker compose up -d
# Wait for /api/v1/healthz to return 200, then mint or fetch an API key.

export VEGO_BASE_URL=http://localhost:8080   # default in compose; the
                                             # scripts default to :8000
                                             # for SDK-side convenience
export VEGO_API_KEY=vego_iot_REPLACE_ME

# TypeScript / Node 20+ (SDK must be built: `cd sdks/npm && npm run build`)
node   sdks/contract-tests/connection-ts.mjs

# PHP 8.1+ (SDK deps installed: `cd sdks/php && composer install`)
php    sdks/contract-tests/connection-php.php

# Flutter / Dart 3+ (deps resolved: `cd sdks/flutter && dart pub get`)
dart   sdks/contract-tests/connection-flutter.dart

# Python 3.11+ (SDK eventually at sdks/python/src/vego_iot_sdk/)
python sdks/contract-tests/connection-python.py
```

Each script exits with one of three codes:

| Code | Meaning   | When it happens                                                                  |
| ---- | --------- | -------------------------------------------------------------------------------- |
| `0`  | PASS      | Engine reachable, SDK loaded, health + list both succeeded.                      |
| `0`  | SKIPPED   | The SDK package is not present (or not yet built) at the expected layout.        |
| `1`  | FAIL      | Engine reachable but SDK couldn't speak to it, OR auth failed, OR network error. |

**Skipped vs failed.** "Skipped" is *quiet* — a stderr warning of the
shape `SDK package missing at sdks/<lang> — skipping` and exit 0. CI
treats this as green so adding a new language to the matrix before the
SDK lands does not break the workflow. "Failed" means the script
located the SDK, called it, and the call raised — that's a real bug,
either in the SDK or in the engine deploy.

### SDK layout the scripts expect

| Lang     | Expected path                              | Detection                                        |
| -------- | ------------------------------------------ | ------------------------------------------------ |
| ts       | `sdks/npm/dist/index.js` (built artefact)  | `existsSync` on the dist; falls back to alias `sdks/typescript/`. |
| php      | `sdks/php/vendor/autoload.php`             | `is_file()`; also checks `sdks/laravel/vendor/`. |
| flutter  | `sdks/flutter/lib/vego_iot.dart`           | `File.existsSync()`; also checks `vego_iot_sdk.dart`. |
| python   | `sdks/python/src/vego_iot_sdk/`            | `pathlib.Path.is_dir()`; also tries top-level `import vego_iot_sdk`. |

---

## 2. JSON case-driven mock-server runners (legacy / parallel)

See `mock-server.py`, `cases/*.json`, and `runners/run_*.{mjs,sh,py,dart}`.

```bash
# 1. Boot the mock server (background)
python sdks/contract-tests/mock-server.py &

# 2. Run any/all SDK runners — each exits non-zero on first failure
python sdks/contract-tests/runners/run_python.py
node   sdks/contract-tests/runners/run_ts.mjs
bash   sdks/contract-tests/runners/run_php.sh
bash   sdks/contract-tests/runners/run_flutter.sh
```

CI: `.github/workflows/sdk-contract.yml`.

### Case schema

```jsonc
{
  "id": "auth-login-happy-path",
  "title": "POST /auth/login returns a JWT",
  "request": {
    "method": "POST",
    "path": "/api/v1/auth/login",
    "headers": { "Idempotency-Key": "..." },   // optional
    "body": { "email": "admin@vego.sa", "password": "test" },
    "mode": "sse",                              // optional — SSE handler
    "max_seconds": 12                           // optional — for SSE
  },
  "expect": {
    "status": 200,
    "content_type": "application/json",         // optional
    "header_has": { "X-Idempotency-Replay": "true" },  // optional
    "body_is_array": true,                      // optional
    "body_length": 3,                           // optional
    "body_array_item_has": { "id": "*" },       // optional
    "body_has": { "access_token": "*" },        // optional
    "body_array_at": {                          // optional
      "path": "data",
      "min_length": 1,
      "item_has": { "slug": "omni.m131_scooter" }
    },
    "signature_check": {                        // optional
      "secret_from_request_body": "secret",
      "signature_field": "signature",
      "signed_body_field": "signed_body"
    },
    "sse_min_events": 5,                        // optional — SSE only
    "sse_terminal_event": "end"                 // optional — SSE only
  },
  "follow_up": { ... }                          // optional — chained 2nd request
}
```

**Wildcard semantics.** In any `body_has` / `body_array_item_has` /
`item_has` block, the literal string `"*"` means *any non-empty value*.
Objects, lists, and strings count as empty when their length is zero.

### How each runner exercises the SDK

- **`run_python.py`** — canonical reference. Plain `httpx`, no SDK
  import. Defines the matcher semantics in 60 lines so the other
  runners have a single source of truth to port.
- **`run_ts.mjs`** — uses `@vego/iot-sdk` (`sdks/npm/`) for cases the
  SDK has a typed method for (`auth.login`, `devices.list/get`,
  `commands.dispatch`); falls back to native `fetch` for SSE, OTA
  jobs, products, webhook signature, and the idempotency replay
  header check.
- **`run_php.sh` → `run_php.php`** — Composer-installs the local
  `vego/iot-sdk` package, then routes the same four cases through
  `VegoClient` and the rest through cURL.
- **`run_flutter.sh` → `run_flutter.dart`** — `dart pub get` in
  `sdks/flutter/`, then runs the Dart runner with the Dart VM (no
  Flutter SDK required).

### Adding a new case

1. Drop a new `cases/NN-my-case.json` file (kebab-case `id`).
2. The numeric prefix controls execution order — useful when a later
   case `depends_on` an earlier one (e.g. idempotency replay).
3. No runner changes needed; every runner glob-loads `cases/*.json`.

### Adding a new SDK runner

1. Author `runners/run_<lang>.{sh,<src>}` that:
   - reads every JSON file in `cases/`,
   - applies the same matcher semantics (`*` = any non-empty),
   - returns non-zero on any failure.
2. Add a job step to `.github/workflows/sdk-contract.yml`.
3. The reference runner (`run_python.py`) is the spec — keep behavior
   identical.

---

When live-engine connection probes fail in CI, the runbook is at
`docs/runbooks/sdk-contract-tests.md`.
