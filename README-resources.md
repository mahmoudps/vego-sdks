# SDK resource modules — cross-language inventory

This file documents the new resource modules added to bring the
TypeScript, PHP and Flutter SDKs in sync with the engine's expanded
`/api/v1/*` surface (RFC §13.2 — `/me`, `/maintenance`, `/notifications`,
`/operators`, `/reports`, `/tenants`, `/products`, `/ota/campaigns`,
`/geofences`, `/audit`).

Each module is a standalone class that takes the SDK's HTTP client in
the constructor and exposes one method per route. The modules are wired
onto each SDK's top-level client (`vego.me`, `vego->me()`, `client.me`).

## Class names

| Resource         | TS class                | PHP class                            | Dart class             |
|------------------|-------------------------|--------------------------------------|------------------------|
| me               | `MeResource`            | `Vego\Iot\Resources\Me`              | `MeResource`           |
| maintenance      | `MaintenanceResource`   | `Vego\Iot\Resources\Maintenance`     | `MaintenanceResource`  |
| notifications    | `NotificationsResource` | `Vego\Iot\Resources\Notifications`   | `NotificationsResource`|
| operators        | `OperatorsResource`     | `Vego\Iot\Resources\Operators`       | `OperatorsResource`    |
| reports          | `ReportsResource`       | `Vego\Iot\Resources\Reports`         | `ReportsResource`      |
| tenants          | `TenantsResource`       | `Vego\Iot\Resources\Tenants`         | `TenantsResource`      |
| products         | `ProductsResource`      | `Vego\Iot\Resources\Products`        | `ProductsResource`     |
| ota.campaigns    | `OtaCampaignsResource`  | `Vego\Iot\Resources\OtaCampaigns`    | `OtaCampaignsResource` |
| geofences        | `GeofencesResource`     | `Vego\Iot\Resources\Geofences`       | `GeofencesResource`    |
| audit            | `AuditResource`         | `Vego\Iot\Resources\Audit`           | `AuditResource`        |

## Method coverage

Every method is wired through the top-level client and follows each
language's idiom (TypeScript: `camelCase`, PHP: `camelCase`, Dart:
`camelCase`).

### `me` — `/api/v1/me/*`

| HTTP                          | TS / PHP / Dart  |
|-------------------------------|------------------|
| `GET /me`                     | `get()`          |
| `GET /me/audit`               | `audit({limit})` |
| `POST /me/data-export`        | `dataExport()`   |
| `POST /me/delete`             | `delete(reason?)`|

### `maintenance` — `/api/v1/maintenance/*`

| HTTP                                  | TS / PHP / Dart       |
|---------------------------------------|-----------------------|
| `GET /maintenance`                    | `list()`              |
| `POST /maintenance`                   | `create(body)`        |
| `PATCH /maintenance/{id}`             | `update(id, patch)`   |
| `POST /maintenance/{id}/close`        | `close(id)`           |

### `notifications` — `/api/v1/notifications/*`

| HTTP                                            | TS / PHP / Dart         |
|-------------------------------------------------|-------------------------|
| `GET /notifications`                            | `list(params)`          |
| `POST /notifications/{id}/ack`                  | `ack(id)`               |
| `POST /notifications/persistent-ack`            | `persistentAck(body)`   |
| `POST /notifications/{event_id}/dismiss`        | `dismiss(eventId)`      |
| `GET /notifications/my-acks`                    | `myAcks(params)`        |
| `GET /notifications/unacked`                    | `unacked(params)`       |

### `operators` — `/api/v1/operators/*`

| HTTP                              | TS / PHP / Dart    |
|-----------------------------------|--------------------|
| `GET /operators`                  | `list()`           |
| `POST /operators/invite`          | `invite(body)`     |
| `PATCH /operators/{id}`           | `patch(id, body)`  |
| `DELETE /operators/{id}`          | `delete(id)`       |

### `reports` — `/api/v1/reports/*`

| HTTP                              | TS / PHP / Dart       |
|-----------------------------------|-----------------------|
| `GET /reports`                    | `list()`              |
| `GET /reports/{id}.json`          | `runJson(id, params)` |
| `GET /reports/{id}.csv`           | `runCsv(id, params)`  |

CSV return type per language:

* TS — `Blob` (works in browsers and Node 18+).
* PHP — `string` (raw CSV bytes).
* Dart — `Uint8List` (binary buffer).

### `tenants` — `/api/v1/tenants/*`

| HTTP                          | TS / PHP / Dart   |
|-------------------------------|-------------------|
| `GET /tenants`                | `list()`          |
| `GET /tenants/{slug}`         | `get(slug)`       |
| `PATCH /tenants/{slug}`       | `patch(slug, body)`|

### `products` — `/api/v1/products/*`

| HTTP                                       | TS / PHP / Dart            |
|--------------------------------------------|----------------------------|
| `GET /products`                            | `list(params)`             |
| `GET /products/{slug}`                     | `get(slug)`                |
| `GET /products/{slug}/docs/{filename}`     | `doc(slug, filename)`      |
| _(URL builder helper)_                     | `docUrl(slug, filename)`   |

Doc return type:
* TS — `Blob`. PHP — `string`. Dart — `Uint8List`. All three are the
  raw bytes; callers choose the format (write-to-disk, stream-to-iframe).

### `ota.campaigns` — `/api/v1/ota/campaigns/*`

| HTTP                                              | TS / PHP / Dart    |
|---------------------------------------------------|--------------------|
| `GET /ota/campaigns`                              | `list(params)`     |
| `POST /ota/campaigns`                             | `create(body)`     |
| `GET /ota/campaigns/{id}`                         | `get(id)`          |
| `GET /ota/campaigns/{id}/devices`                 | `devices(id)`      |
| `POST /ota/campaigns/{id}/start`                  | `start(id)`        |
| `POST /ota/campaigns/{id}/pause`                  | `pause(id)`        |
| `POST /ota/campaigns/{id}/resume`                 | `resume(id)`       |
| `POST /ota/campaigns/{id}/abort`                  | `abort(id)`        |
| `POST /ota/campaigns/{id}/rollback`               | `rollback(id)`     |

### `geofences` — `/api/v1/geofences/*`

| HTTP                              | TS / PHP / Dart    |
|-----------------------------------|--------------------|
| `GET /geofences`                  | `list()`           |
| `POST /geofences`                 | `create(body)`     |
| `PATCH /geofences/{id}`           | `update(id, body)` |
| `DELETE /geofences/{id}`          | `delete(id)`       |

### `audit` — `/api/v1/audit`

| HTTP                  | TS / PHP / Dart     |
|-----------------------|---------------------|
| `GET /audit`          | `list({limit})`     |

## Binary response handling

Some endpoints return binary (`/reports/*.csv`, `/products/*/docs/*`):

* **TypeScript** — both methods request the URL through the standard
  `VegoClient.request` pipeline; the client returns a `Blob` when the
  response `content-type` is non-JSON. Callers can plug the blob into
  `URL.createObjectURL(blob)` for a download anchor (browser) or
  `await blob.arrayBuffer()` to read it as `Uint8Array` (Node 18+).
* **PHP** — `Reports::runCsv` and `Products::doc` build a dedicated
  Guzzle client that bypasses the JSON-aware `VegoClient::decode` path,
  reading the raw `(string) $res->getBody()`. The string can be
  `file_put_contents()`-ed or echoed as a download response.
* **Dart** — same pattern as PHP: `ReportsResource.runCsv` and
  `ProductsResource.doc` use a private `http.Client` so they can pull
  `res.bodyBytes` as a `Uint8List`. Pass `httpClient:` in the
  constructor for tests / shared pools.

## Sample CSV download (TS — three lines)

```ts
const blob = await vego.reports.runCsv("device_health", { since: "2025-01-01" });
const url = URL.createObjectURL(blob);
Object.assign(document.createElement("a"), { href: url, download: "device-health.csv" }).click();
```

(Node callers replace the last line with
`await writeFile("device-health.csv", new Uint8Array(await blob.arrayBuffer()))`.)
