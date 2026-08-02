# vego-iot-sdk

Official **Python** SDK for the Vego IoT platform. Async-first REST +
WebSocket client with typed canonical models. Works on Python 3.10+ —
runs on CPython, PyPy, and inside `asyncio`, `anyio`, or `trio` event
loops.

## Install

Supported install today, pinned to the immutable public SDK release:

```bash
pip install "git+https://github.com/mahmoudps/vego-sdks@sdks-v0.2.0#subdirectory=python"
```

Future registry command, after PyPI publication and clean smoke install
are confirmed:

```bash
pip install vego-iot-sdk
```

Requires Python 3.10 or newer. The only runtime dependencies are
[`httpx`](https://www.python-httpx.org/) and
[`websockets`](https://websockets.readthedocs.io/).

## Quickstart

```python
import asyncio
from vego_iot_sdk import VegoClient

async def main() -> None:
    async with VegoClient(
        base_url="https://app.iot.vego.sa",
        api_key="vego_iot_...",            # or token="<jwt>"
    ) as vego:
        devices = await vego.devices.list(vendor="tbit")
        print(f"found {len(devices)} TBIT devices")

        matrix = await vego.commands.matrix(device_id=devices[0]["id"])
        if not vego.commands.supports_command(matrix["data"], "unlock"):
            raise RuntimeError("unlock is not supported by this product/adapter")

        ack = await vego.commands.dispatch(
            devices[0]["id"], {"name": "unlock", "user_id": 42}, transport="mqtt"
        )
        print("unlock:", ack["status"])

        async for ev in vego.twin_stream(device_id=devices[0]["id"]):
            print(ev["device_id"], ev["device_twin"])

asyncio.run(main())
```

## Authentication

Either a long-lived API key (`vego_iot_...`) or an operator JWT:

```python
# API key — created in the Vego dashboard → Settings → API keys.
client = VegoClient(base_url=BASE_URL, api_key="vego_iot_...")

# Operator JWT — log in with email + password.
client = VegoClient(base_url=BASE_URL)
await client.auth.login("admin@example.com", "...")
```

The credentials ride every REST request as `Authorization: Bearer ...`.
The live event stream uses the same bearer credential in the WebSocket
handshake header; the SDK never places tokens in the WebSocket URL.

## REST resources

Stable integration and operator-panel domains are exposed under typed
resource modules attached to the client:

| Resource | Description |
| -------- | ----------- |
| `client.auth`           | Login / logout / `me()` |
| `client.devices`        | List / get / patch / delete / sessions |
| `client.commands`       | Strict command matrix, canonical schemas, and supported dispatch |
| `client.events`         | Query historical events |
| `client.vendors`        | Adapter catalogue + per-vendor vocabulary |
| `client.health`         | `healthz`, `readyz` |
| `client.status`         | Engine subsystem snapshot |
| `client.ota`            | Firmware images + jobs |
| `client.ota_campaigns`  | Wave-based rollout orchestration |
| `client.simulators`     | Spawn / stop test devices |
| `client.me`             | Caller identity, audit, data export, self-delete |
| `client.audit`          | Admin-wide audit log |
| `client.notifications`  | Alarm + insight feed with persistent ack |
| `client.operators`      | Admin user management |
| `client.tenants`        | Tenant quotas + usage |
| `client.products`       | Read-only product catalogue |
| `client.reports`        | JSON + CSV reports |
| `client.maintenance`    | Maintenance task ledger |
| `client.geofences`      | GeoJSON fence catalogue, live status, simulation |
| `client.admin`          | API keys, webhook endpoints, service ops |

Operational endpoints that stay intentionally low-level (bulk device
actions, notification preferences, simulator scenario authoring,
webhook test/replay, API-key purge, canonical enum introspection) are
reachable through the low-level helper:

```python
raw = await client.request("GET", "/api/v1/admin/audit",
                           query={"since": "2026-05-01T00:00:00Z"})
```

## Dispatching commands

All canonical commands are typed via `TypedDict`, but canonical schemas are
vocabulary only. Read `/api/v1/command-matrix` through `client.commands.matrix`
before showing or sending a command. The SDK auto-fills an `idempotency_key`
so retries are safe out of the box.

```python
matrix = await client.commands.matrix(device_id=id)
supported = matrix["data"]

if client.commands.supports_command(supported, "unlock"):
    await client.commands.dispatch(id, {"name": "unlock", "user_id": 7})

if client.commands.supports_command(supported, "voice_prompt"):
    await client.commands.dispatch(id, {"name": "voice_prompt", "voice_id": "welcome"})

if client.commands.supports_command(supported, "unlock_external"):
    await client.commands.dispatch(id, {"name": "unlock_external", "target": "battery"})

# Omni M131 only: head_light on/off with rear_light off.
omni_matrix = await client.commands.matrix(adapter_name="omni.m131_scooter.mqtt")
if client.commands.supports_command(omni_matrix["data"], "set_led"):
    await client.commands.set_led(omni_id, head_light="on", rear_light="off")

# TBIT-only parameter-bag write.
if client.commands.supports_command(supported, "set_param"):
    await client.commands.dispatch(id, {"name": "set_param", "values": {"PULSE": "120"}})

# Force a transport — useful during a brief MQTT outage.
await client.commands.dispatch(id, {"name": "lock"}, transport="mqtt")
# Use transport="tcp_binary" only for TBIT binary-TCP fallback devices.
```

TBIT product matrices intentionally do not expose `set_led` or headlight
commands. Unsupported or deferred commands fail closed with structured API
errors such as `command_not_supported_for_product`.

The command resource also exposes typed helper methods for every
hardware-supported canonical command in
[`../contract-tests/command-matrix.json`](../contract-tests/command-matrix.json).
Use the live engine `/api/v1/vendors` and `/api/v1/canonical/schemas`
responses to decide whether a selected adapter, device kind, and
transport can execute that command. Helper availability does not bypass
the backend adapter `supports(...)` check.

TBIT V1.0.3 devices are exposed through `tbit.v103_scooter.mqtt`,
`tbit.v103_scooter.tcp_binary`, `tbit.v103_ebike.mqtt`, and
`tbit.v103_ebike.tcp_binary`. For TBIT MQTT, `get_status` is a telemetry
trigger; read `heartbeat`, `location`, `bms_info`, or the Device Twin for
the actual state.

## WebSocket stream

For live dashboards and partner sync, seed from REST and subscribe to
the canonical digital-twin feed:

```python
device = await client.devices.get(device_id)
twin = await client.devices.twin(device_id)
print(twin.get("reported", {}))

async for ev in client.twin_stream(device_id=device_id):
    print(ev["device_twin"], ev.get("patch"))
```

`device_twin.reported.patch` is updated only after physical telemetry
changes the reported projection. It covers lights, locks, battery,
charging, signal, GPS, ride state, and alarms for every adapter.

```python
await client.devices.patch_twin_desired(
    device_id,
    {"headlight": "on"},
    if_match=latest_twin_etag,
)
```

Desired writes are optimistic-concurrency protected with `If-Match`;
they do not confirm physical state without a reported Twin patch.

```python
async for ev in client.stream(kinds=["location", "heartbeat", "alarm"]):
    if ev["kind"] == "location":
        print(ev["device_id"], ev["lat"], ev["lng"])
    elif ev["kind"] == "alarm":
        print("ALARM", ev["alarm_type"])
```

The stream reconnects with exponential backoff if the socket drops and
replays the subscription filter on every reconnect. For strict gap
recovery, persist the last seen event timestamp/id in your app and query
`client.events.query(...)` after reconnect.

## Webhook signature verification

Inbound webhooks are signed with HMAC-SHA256 over a Stripe-style
envelope (`X-Vego-Signature: t=<unix-seconds>, v1=<hex>`). Verify
deliveries with the bundled helper — timing-safe and replay-protected:

```python
from vego_iot_sdk import verify_webhook_signature

result = verify_webhook_signature(
    secret="whsec_...",
    body=request.body,                        # raw bytes
    signature_header=request.headers["x-vego-signature"],
)
if not result.valid:
    return Response(status=400, body=result.reason or "bad signature")
```

The verifier never throws — failure modes are returned as the `reason`
field so callers can map directly to HTTP status codes.

## Pagination + retry helpers

```python
from vego_iot_sdk import paginate, with_retry

# Iterate every page transparently.
async for device in paginate(lambda cursor: client.devices.list_page(cursor=cursor)):
    handle(device)

# Wrap any awaitable in jittered exponential backoff.
result = await with_retry(lambda: client.devices.list(), max_attempts=5)
```

## Error handling

Every non-2xx response raises a typed `VegoError` subclass:

```python
from vego_iot_sdk import VegoError, VegoAuthError, VegoNotFoundError

try:
    await client.devices.get("does-not-exist")
except VegoNotFoundError:
    ...
except VegoAuthError as e:
    print("re-authenticate:", e.detail)
except VegoError as e:
    print("status:", e.status, "detail:", e.detail)
```

## Lifecycle

`VegoClient` owns an `httpx.AsyncClient` internally. Either use it as
an `async with` context manager (recommended) or call `await
client.aclose()` when you're done:

```python
async with VegoClient(base_url=..., api_key=...) as client:
    ...
# httpx pool is closed here

# or
client = VegoClient(base_url=..., api_key=...)
try:
    ...
finally:
    await client.aclose()
```

## License

This package is distributed under the Vego Group proprietary license —
see the `LICENSE` file. Commercial use requires an agreement with Vego
Group; contact `engineering@vego.sa` for licensing questions.
