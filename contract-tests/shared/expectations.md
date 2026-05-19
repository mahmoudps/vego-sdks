# SDK contract expectations

Every first-party Vego IoT SDK (TypeScript, PHP / Laravel, Flutter,
Python — coming) must demonstrate the capabilities below. The
mock-server + JSON cases in `../cases/` cover the wire-level checks;
each SDK then proves its **typed surface** wraps that wire contract in
its own `tests/` suite.

Reference: RFC-VEGO-IOT-001 §15.5.

## Capabilities every SDK must ship

### 1. Bearer-token auth

- `auth.login(email, password)` returns `{access_token, role, email}`
  and caches the JWT on the client so subsequent requests carry
  `Authorization: Bearer <jwt>`.
- API-key auth is accepted on the same header — the engine
  discriminates by the `vego_iot_` prefix.

### 2. Paginated list iterator

- Every list endpoint takes `limit` (default 100, max 500) and
  `offset` (0-based). The SDK should expose either an iterator
  (`for await (const dev of client.devices.iter())`) or an explicit
  page helper.

### 3. Idempotency-Key helper

- `commands.dispatch()` must auto-generate a UUIDv4 idempotency key
  when the caller doesn't supply one, and accept a caller-supplied
  key for retry safety.
- A second dispatch with the same key MUST return the cached
  response (`X-Idempotency-Replay: true` header on the wire).

### 4. Retry policy

- Network errors and 502 / 503 / 504 responses are retried with
  exponential backoff (capped at 3 attempts by default, full jitter).
- 4xx responses are NOT retried; they raise the SDK's exception type
  with the RFC 7807 `detail` field surfaced via `.message`.

### 5. Webhook signature verify helper

- The engine signs every webhook delivery as
  `X-Vego-Signature: t=<unix>, v1=<hex_hmac_sha256>` where the signed
  payload is the literal string `"<unix>.<body>"` (body is the raw
  request body bytes the receiver got).
- Each SDK exports a `verify(signature, body, secret, [max_skew=300s])`
  helper that returns true on a valid signature and false otherwise.
- The contract case `webhook-signature-verify` triggers a signed
  delivery from the mock server; runners reconstruct the HMAC and
  compare with the server's value.

### 6. Live event subscribe

- Browser / Node: WebSocket via `client.subscribe(filter)` returning a
  hot `Observable` / `EventEmitter`. Auto-reconnect with exponential
  backoff.
- PHP: blocking iterator backed by `ratchet/pawl`.
- Flutter / Dart: `Stream<VegoEvent>` returned by `client.stream()`.
- The contract suite exercises SSE (`/events?stream=true`) rather than
  WebSocket so the mock-server stays trivially testable; SDKs MAY
  prefer WebSocket in production.
- Every SDK must expose the durable Device Twin feed. REST
  `devices.twin(id)`, REST `Device.device_twin`, WebSocket
  `kind=device_twin.reported.patch`, webhooks, and SDK helpers all carry
  the same current projection. Integration code should seed from
  `devices.twin(id)` and then subscribe to `device_twin.reported.patch`
  instead of rebuilding device state from raw vendor events.

### 7. RFC 7807 error mapping

- Non-2xx responses with `content-type: application/problem+json` are
  parsed into the SDK's exception type. Fields exposed:
  `status`, `title`, `detail`, plus the raw body for fallthrough.

## Case-by-case requirements

| Case ID                            | Surface that must be tested in the SDK's own suite |
|-------------------------------------|----------------------------------------------------|
| `auth-login-happy-path`             | `auth.login()` persists token by default            |
| `auth-login-failure`                | 401 raises typed exception with RFC 7807 detail     |
| `list-devices`                      | typed `Device[]` shape includes `device_twin`       |
| `get-device-by-id`                  | UUID encoded safely; `device_twin` snapshot preserved |
| `get-device-404`                    | 404 raises typed `NotFound` (or generic Vego error) |
| `device-twin-desired-patch`         | typed desired-state helper sends `If-Match` and returns desired/delta |
| `send-command-happy-path`           | auto-supplies idempotency key if missing            |
| `send-command-idempotency-replay`   | second call returns the same ack (replay header)    |
| `paginate-events`                   | `limit`/`offset` round-trip; iterator semantics     |
| `sse-stream-connect-close`          | live stream connects and ends cleanly               |
| `webhook-signature-verify`          | `Webhooks.verify()` accepts mock-server signatures  |
| `products-list`                     | `Product` shape parses cleanly                      |
| `ota-campaign-create`               | admin-scope POST round-trips OtaJob shape           |

## Reporting

Each runner prints a `[PASS]` / `[FAIL]` row per case and exits non-zero
on any failure. CI (`.github/workflows/sdk-contract.yml`) gates merges on
all four runners passing.
