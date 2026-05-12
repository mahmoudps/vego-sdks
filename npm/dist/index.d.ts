/**
 * Canonical types for the Vego IoT Engine — kept loose where the engine
 * itself uses ``dict | None`` so the SDK stays useful without a code-gen
 * step on every event-schema tweak.
 *
 * Field names mirror the engine's Pydantic models. When the wire schema
 * changes, run the upstream `pytest tests/unit/codec/test_canonical.py`
 * suite to detect drift, then bump the SDK version.
 */
type UUID = string;
type ISODate = string;
type DeviceKind = "scooter" | "ebike" | "horselock" | "bike" | "unknown";
type TargetMode = "live" | "simulated";
type TransportKind = "tcp" | "tcp_binary" | "mqtt" | "ble" | "sim_loopback";
interface Device {
    id: UUID;
    imei: string;
    label: string | null;
    vendor: string;
    adapter_name: string;
    device_kind: DeviceKind;
    hardware_type: string | null;
    target_mode: TargetMode;
    last_seen_at: ISODate | null;
    fw_versions: Record<string, string>;
    tags: Record<string, unknown>;
    last_battery_soc?: number | null;
    last_battery_voltage_v?: number | null;
    last_lat?: number | null;
    last_lng?: number | null;
    last_lock_sta?: number | null;
    last_charging?: boolean | null;
    last_csq?: number | null;
    last_error_code?: number | null;
    last_iot_vpc?: number | null;
    last_event_time?: ISODate | null;
}
interface DevicesQuery {
    vendor?: string;
    device_kind?: DeviceKind;
    imei?: string;
    /** Returned-row offset (0-based). Engine caps `limit` at 500. */
    offset?: number;
    limit?: number;
}
type EventKind = "device_registered" | "check_in" | "heartbeat" | "location" | "command_ack" | "lock_event" | "alarm" | "bms_info" | "battery_pack" | "config_info" | "user_behavior" | "rfid_event" | "rfid_admin_ack" | "ble_mac_info" | "ota_progress" | "network_event" | "unknown_topic";
/** Discriminated event envelope — every event has a ``kind`` field plus
 * its own typed payload. The SDK exposes both the discriminated union and
 * a generic ``Event`` alias for callers that don't want to narrow. */
interface EventBase {
    id?: UUID;
    device_id: UUID;
    kind: EventKind;
    time?: ISODate;
    received_at?: ISODate;
    payload?: Record<string, unknown>;
}
interface LocationEvent extends EventBase {
    kind: "location";
    lat: number;
    lng: number;
    altitude_m?: number | null;
    speed_kmh?: number | null;
    heading_deg?: number | null;
    valid: boolean;
    source: "gps" | "lbs" | "wifi";
}
interface HeartbeatEvent extends EventBase {
    kind: "heartbeat";
    voltage_pct?: number | null;
    battery_voltage_v?: number | null;
    csq?: number | null;
    sys_soc?: number | null;
    lock_state?: number | null;
    charging?: boolean | null;
}
interface AlarmEvent extends EventBase {
    kind: "alarm";
    alarm_type: string;
    cleared?: boolean;
}
interface CommandAckEvent extends EventBase {
    kind: "command_ack";
    command_id: UUID;
    code: number;
    detail?: string;
    operation_id?: number | null;
}
interface LockEvent extends EventBase {
    kind: "lock_event";
    operate: "lock" | "unlock";
    lock_target: "vehicle" | "battery" | "cable" | "helmet" | "hub";
    result: "success" | "failure";
}
interface BmsInfoEvent extends EventBase {
    kind: "bms_info";
    voltage?: number | null;
    current?: number | null;
    temperature?: number | null;
    cycles?: number | null;
    capacity_pct?: number | null;
    health_pct?: number | null;
    battery_voltage_v?: number | null;
    state_of_charge_pct?: number | null;
    extras?: {
        pack_serial?: string;
        manufacturer?: string;
        bms_version?: string;
        cell_voltages_v?: number[];
        [k: string]: unknown;
    };
}
type CanonicalEvent = LocationEvent | HeartbeatEvent | AlarmEvent | CommandAckEvent | LockEvent | BmsInfoEvent | EventBase;
interface EventsQuery {
    device_id?: UUID;
    kind?: EventKind;
    since?: ISODate;
    until?: ISODate;
    limit?: number;
    offset?: number;
}
/** Every canonical command shares this envelope; concrete commands add
 * their own fields. The discriminator is ``name``. */
interface CommandBase {
    name: string;
    idempotency_key?: UUID;
    expects_ack?: boolean;
    ack_timeout_sec?: number;
    notes?: string | null;
}
interface UnlockCommand extends CommandBase {
    name: "unlock";
    user_id?: number;
    reset_ride_time?: boolean;
}
interface LockCommand extends CommandBase {
    name: "lock";
}
interface LocateCommand extends CommandBase {
    name: "locate";
}
interface RingCommand extends CommandBase {
    name: "ring";
    times?: number;
}
interface PowerOffCommand extends CommandBase {
    name: "power_off";
}
interface RebootCommand extends CommandBase {
    name: "reboot";
}
interface VoicePromptCommand extends CommandBase {
    name: "voice_prompt";
    voice_id: string | number;
}
interface QueryParamCommand extends CommandBase {
    name: "query_param";
    parameters: string[];
}
interface SetParamCommand extends CommandBase {
    name: "set_param";
    values: Record<string, string>;
}
interface GeofenceAccCommand extends CommandBase {
    name: "geofence_acc";
    enable: boolean;
}
interface BatterySwapCommand extends CommandBase {
    name: "battery_swap";
    operation: "unlock" | "lock";
}
interface PauseRideCommand extends CommandBase {
    name: "pause_ride";
}
interface ResumeRideCommand extends CommandBase {
    name: "resume_ride";
}
interface ForceUnlockCommand extends CommandBase {
    name: "force_unlock";
    reason: string;
}
interface ArmAntitheftCommand extends CommandBase {
    name: "arm_antitheft";
}
interface FusionLocateCommand extends CommandBase {
    name: "fusion_locate";
}
interface UnlockExternalCommand extends CommandBase {
    name: "unlock_external";
    target: "battery" | "cable" | "helmet" | "hub";
}
interface LockExternalCommand extends CommandBase {
    name: "lock_external";
    target: "battery" | "cable" | "helmet" | "hub";
}
type CanonicalCommand = UnlockCommand | LockCommand | LocateCommand | RingCommand | PowerOffCommand | RebootCommand | VoicePromptCommand | QueryParamCommand | SetParamCommand | GeofenceAccCommand | BatterySwapCommand | PauseRideCommand | ResumeRideCommand | ForceUnlockCommand | ArmAntitheftCommand | FusionLocateCommand | UnlockExternalCommand | LockExternalCommand | (CommandBase & Record<string, unknown>);
interface CommandAck {
    status: "queued" | "acked" | "timeout" | "failed";
    code?: number;
    detail?: string;
    correlation_id?: UUID;
    operation_id?: number | null;
    latency_ms?: number | null;
}
interface VendorAdapter {
    name: string;
    vendor: string;
    description: string;
    package: string;
    version: string;
    capabilities: string[];
    transports: TransportKind[];
    device_kinds: DeviceKind[];
}
interface VendorCatalogVoice {
    id: number;
    name: string;
    label: string;
}
interface VendorCatalogParameter {
    name: string;
    kind: string;
    scope: string;
    label: string;
}
interface VendorCatalogEntry {
    id: number;
    name: string;
    label: string;
}
interface VendorCatalog {
    voices?: VendorCatalogVoice[];
    parameters?: VendorCatalogParameter[];
    remote_control?: VendorCatalogEntry[];
    alarms?: VendorCatalogEntry[];
    auto_events?: VendorCatalogEntry[];
}
interface AuthSession {
    access_token: string;
    role: string;
    email: string;
}
interface FirmwareImage {
    id: UUID;
    vendor: string;
    hardware_type: string;
    version: string;
    size_bytes: number;
    checksum_sha256: string | null;
    uploaded_at: ISODate;
    notes?: string | null;
}
interface OtaJob {
    id: UUID;
    firmware_image_id: UUID;
    device_id: UUID;
    state: "pending" | "in_progress" | "completed" | "failed" | "cancelled";
    update_type: string;
    bytes_done: number;
    bytes_total: number;
    started_at: ISODate;
    finished_at: ISODate | null;
    last_error?: string | null;
}
interface SimRun {
    id: string;
    pid: number;
    running: boolean;
    exit_code: number | null;
    started_at: ISODate;
    vendor: string;
    transport: string;
    kind: string;
    count: number;
    command: string;
}
interface SimSpawnRequest {
    vendor: "omni" | "tbit" | string;
    transport: "tcp" | "tcp_binary" | "mqtt" | string;
    kind: "scooter" | "ebike" | "horselock" | string;
    count: number;
    bbox?: [number, number, number, number];
    scenario?: string;
    engine_host?: string;
    tcp_port?: number;
    mqtt_port?: number;
}
interface ApiKeySummary {
    id: UUID;
    name: string;
    prefix: string;
    scopes: string[];
    /** Inferred role — matches a ROLE_PRESETS bundle exactly, or
     * "custom" when the operator hand-picked scopes. */
    role: string;
    created_at: ISODate;
    last_used_at: ISODate | null;
    expires_at: ISODate | null;
    revoked_at: ISODate | null;
}
/** Returned by `POST /admin/api-keys` — the FULL token is visible only at
 * creation time; only the prefix + hash are stored server-side after. */
interface ApiKeyCreated extends ApiKeySummary {
    token: string;
}
/** One entry in the role catalogue returned by
 * `GET /admin/api-keys/roles`. Use these to render a curated role
 * picker in your own admin UI; falling back to `permissions` for the
 * grouped fine-tuning view. */
interface ApiKeyRolePreset {
    key: string;
    label: string;
    description: string;
    scopes: string[];
}
/** Permission groups (resource-organised view of the scope catalogue)
 * from `GET /admin/api-keys/permissions`. */
interface PermissionGroup {
    key: string;
    label: string;
    scopes: string[];
}
interface Webhook {
    id: UUID;
    name: string;
    url: string;
    event_filter: string[];
    secret?: string;
    active: boolean;
    created_at: ISODate;
    last_delivery_at: ISODate | null;
    last_status_code: number | null;
}
interface WebhookDelivery {
    id: UUID;
    webhook_id: UUID;
    event_kind: string;
    attempt: number;
    status_code: number | null;
    duration_ms: number | null;
    error: string | null;
    delivered_at: ISODate;
}
interface DeviceSession {
    id: UUID;
    device_id: UUID;
    transport: TransportKind;
    remote_addr: string | null;
    started_at: ISODate;
    ended_at: ISODate | null;
    bytes_in: number;
    bytes_out: number;
    reason?: string | null;
}
declare class VegoError extends Error {
    readonly status: number;
    readonly detail: string;
    readonly body: unknown;
    constructor(status: number, detail: string, body?: unknown);
}

/**
 * REST client — wraps every documented `/api/v1/*` endpoint behind typed
 * resource modules. Uses the native `fetch` API so the package runs in
 * browsers, Node 18+, Deno, Bun, and Cloudflare Workers without any
 * transitive dependency.
 */

interface VegoClientOptions {
    /** Base URL of the engine — typically ``https://app.iot.vego.sa``. */
    baseUrl: string;
    /** Pre-authenticated JWT bearer token (skip ``auth.login`` if supplied). */
    token?: string;
    /** Long-lived API key minted in Settings → API keys. Tokens that start
     * with ``vego_iot_`` are auto-detected; this option just clarifies
     * intent. Mutually exclusive with ``token``. */
    apiKey?: string;
    /** Per-request timeout in ms. Default 15s. */
    timeoutMs?: number;
    /** Override the global ``fetch`` (e.g. for tests). */
    fetch?: typeof fetch;
    /** Called with ``(req, res)`` after every request — handy for tracing. */
    onResponse?: (req: {
        method: string;
        url: string;
    }, res: Response) => void;
}
declare class VegoClient$1 {
    readonly baseUrl: string;
    private _token;
    private readonly timeoutMs;
    private readonly _fetch;
    private readonly onResponse?;
    readonly auth: AuthResource;
    readonly devices: DevicesResource;
    readonly commands: CommandsResource;
    readonly events: EventsResource;
    readonly vendors: VendorsResource;
    readonly health: HealthResource;
    readonly ota: OtaResource;
    readonly simulators: SimulatorsResource;
    readonly status: StatusResource;
    readonly admin: AdminResource;
    constructor(opts: VegoClientOptions);
    /** Currently-set JWT, if any. Returned untouched (no escaping). */
    get token(): string | undefined;
    setToken(token: string | undefined): void;
    /** Low-level request helper — exposed so callers can hit not-yet-typed
     * endpoints without dropping out of the SDK.
     *
     * Pass ``bodyRaw: true`` to send ``body`` as-is (e.g. a FormData for
     * multipart uploads); otherwise the body is JSON-stringified and
     * ``Content-Type: application/json`` is forced. */
    request<T>(method: string, path: string, opts?: {
        query?: Record<string, unknown>;
        body?: unknown;
        bodyRaw?: boolean;
        headers?: Record<string, string>;
    }): Promise<T>;
}
declare class AuthResource {
    private readonly c;
    constructor(c: VegoClient$1);
    /** POST /api/v1/auth/login — accepts email + password, returns a JWT.
     * Also persists the token on the client so subsequent calls are
     * authenticated; pass ``{ persist: false }`` to opt out. */
    login(email: string, password: string, opts?: {
        persist?: boolean;
    }): Promise<AuthSession>;
    me(): Promise<Record<string, unknown>>;
    logout(): void;
}
declare class DevicesResource {
    private readonly c;
    constructor(c: VegoClient$1);
    list(query?: DevicesQuery): Promise<Device[]>;
    get(id: UUID): Promise<Device>;
    update(id: UUID, patch: Partial<Pick<Device, "label" | "target_mode" | "tags">>): Promise<Device>;
    /** Soft-delete the device (preserves event history). Admin scope only. */
    delete(id: UUID): Promise<void>;
    /** Recent transport sessions for the device (TCP / MQTT / BLE handshakes). */
    sessions(id: UUID): Promise<DeviceSession[]>;
}
declare class CommandsResource {
    private readonly c;
    constructor(c: VegoClient$1);
    /** POST /api/v1/commands — dispatch a canonical command. The SDK
     * synthesises an idempotency_key when the caller omits it so retries
     * are safe. */
    dispatch(device_id: UUID, command: CanonicalCommand, opts?: {
        transport?: "tcp" | "tcp_binary" | "mqtt" | "ble";
    }): Promise<CommandAck>;
    /** GET /api/v1/canonical/schemas — JSON-Schema definitions for every
     * command + category mapping. Used by the SPA's CommandConsole to
     * render dynamic forms. */
    schemas(): Promise<{
        categories: Record<string, string[]>;
        commands: Record<string, {
            model: string;
            schema: unknown;
        }>;
    }>;
}
declare class EventsResource {
    private readonly c;
    constructor(c: VegoClient$1);
    query(q?: EventsQuery): Promise<CanonicalEvent[]>;
}
declare class VendorsResource {
    private readonly c;
    constructor(c: VegoClient$1);
    list(): Promise<VendorAdapter[]>;
    /** GET /api/v1/vendors/{name}/catalog — vendor-specific vocabulary
     * (voice IDs, parameter names, alarms…) so clients can render typed
     * pickers without hard-coding each vendor's vocabulary. */
    catalog(name: string): Promise<VendorCatalog>;
}
declare class HealthResource {
    private readonly c;
    constructor(c: VegoClient$1);
    healthz(): Promise<{
        status: "ok";
    }>;
    readyz(): Promise<{
        status: "ready" | "degraded";
    }>;
}
declare class StatusResource {
    private readonly c;
    constructor(c: VegoClient$1);
    /** GET /api/v1/status — engine subsystems + adapters + protocols. */
    get(): Promise<Record<string, unknown>>;
}
declare class OtaResource {
    private readonly c;
    constructor(c: VegoClient$1);
    list(): Promise<FirmwareImage[]>;
    /** Upload a firmware image. The browser builds the multipart body from
     * a `File`/`Blob`; Node callers pass a `Buffer` (which the global
     * ``Blob`` polyfill on Node 18+ converts cleanly). */
    upload(opts: {
        vendor: string;
        hardwareType: string;
        version: string;
        file: Blob | Uint8Array;
        filename?: string;
        notes?: string;
    }): Promise<FirmwareImage>;
    jobs(): Promise<OtaJob[]>;
}
declare class SimulatorsResource {
    private readonly c;
    constructor(c: VegoClient$1);
    list(): Promise<SimRun[]>;
    spawn(req: SimSpawnRequest): Promise<SimRun>;
    stop(id: string): Promise<SimRun>;
}
declare class AdminResource {
    private readonly c;
    constructor(c: VegoClient$1);
    readonly apiKeys: {
        /** Mint a new API key. Either pass ``role`` (one of the curated
         * preset names from ``apiKeys.roles()``) to get a vetted scope
         * bundle, or pass ``scopes`` directly for hand-picked permissions.
         * Both can be combined — the union is granted, with no duplicates.
         *
         * The full ``vego_iot_…`` token is returned ONLY at creation time;
         * persist it immediately, the server only keeps SHA-256(token) + a
         * 4-char prefix afterwards. */
        create: (body: {
            name: string;
            role?: string | null;
            scopes?: string[];
            expires_at?: string | null;
        }) => Promise<ApiKeyCreated>;
        list: () => Promise<ApiKeySummary[]>;
        /** Revoke a key. Cache is invalidated immediately — the next request
         * with the revoked key returns 401 within milliseconds. */
        revoke: (id: UUID) => Promise<ApiKeySummary>;
        /** GET /api/v1/admin/api-keys/scopes — flat catalogue of grantable
         * scope strings (`events:read`, `commands:write`, `admin:*`, …). */
        scopes: () => Promise<string[]>;
        /** GET /api/v1/admin/api-keys/roles — curated role presets the SPA
         * uses for its "New API Key" picker. Use these to render the same
         * picker in your own admin UI. */
        roles: () => Promise<ApiKeyRolePreset[]>;
        /** GET /api/v1/admin/api-keys/permissions — scopes grouped by
         * resource (devices / events / commands / OTA / admin). Drives the
         * grouped fine-tuning view in the SPA. */
        permissions: () => Promise<PermissionGroup[]>;
    };
    readonly webhooks: {
        create: (body: {
            name: string;
            url: string;
            event_filter: string[];
            secret?: string;
            active?: boolean;
        }) => Promise<Webhook>;
        list: () => Promise<Webhook[]>;
        update: (id: UUID, patch: Partial<Pick<Webhook, "name" | "url" | "event_filter" | "secret" | "active">>) => Promise<Webhook>;
        delete: (id: UUID) => Promise<void>;
        /** Recent webhook delivery attempts. Pass ``since`` to scope a
         * window; pass ``min_attempt=2`` to surface retries only. */
        deliveries: (query?: {
            since?: string;
            webhook_id?: UUID;
            min_attempt?: number;
            limit?: number;
        }) => Promise<WebhookDelivery[]>;
    };
    readonly services: {
        /** Force the MQTT bridge to drop + reconnect (use after a broker
         * password rotation). */
        mqttReconnect: () => Promise<{
            ok: true;
        }>;
        /** Re-discover vendor adapters via entry points + local-register
         * fallback. Picks up newly-installed plug-ins without restarting
         * the container. */
        pluginsReload: () => Promise<{
            ok: true;
            adapters: string[];
        }>;
        /** Drop all in-memory caches (API-key cache, schema cache, …). */
        cacheClear: () => Promise<{
            ok: true;
        }>;
        /** Flush queued webhook deliveries immediately. */
        webhooksFlush: () => Promise<{
            ok: true;
            flushed: number;
        }>;
    };
}

/**
 * WebSocket client — auto-reconnect with exponential backoff and JSON
 * frame parsing. Exposes an async iterable so consumers write
 * straightforward ``for await`` loops:
 *
 *   const stream = client.stream({ kinds: ["location","alarm"] });
 *   for await (const ev of stream) handle(ev);
 *
 * The stream stays open until the consumer calls ``stream.close()`` or
 * the WebSocket fails permanently after `maxAttempts` reconnects.
 */

interface StreamOptions {
    /** Filter the WS feed by event kind. Empty / undefined = receive all. */
    kinds?: EventKind[];
    /** Filter by device id. */
    device_id?: string;
    /** Max reconnect attempts before the stream errors out. Default: infinite. */
    maxAttempts?: number;
    /** Initial backoff in ms; doubles each attempt up to 30 s. Default: 1000. */
    backoffMs?: number;
    /** Optional WebSocket implementation override (Node 22+ has a global). */
    WebSocketImpl?: typeof WebSocket;
    /** Called when the underlying socket connects / reconnects. */
    onConnect?: () => void;
    /** Called when the underlying socket closes / errors (non-fatal). */
    onDisconnect?: (reason: string) => void;
}
interface EventStream extends AsyncIterable<CanonicalEvent> {
    /** Close the stream — releases the WebSocket and resolves the iterator. */
    close(): void;
    /** Whether the underlying socket is currently open. */
    readonly connected: boolean;
}
declare function openStream(baseUrl: string, token: string, opts?: StreamOptions): EventStream;

/**
 * @vego/iot-sdk — official TypeScript SDK for the Vego IoT Engine.
 *
 * Universal client covering REST + WebSocket. Works in browsers, Node
 * 18+, Deno, Bun and Cloudflare Workers without transitive deps.
 *
 * Quick start:
 *
 * ```ts
 * import { VegoClient } from "@vego/iot-sdk";
 *
 * const vego = new VegoClient({ baseUrl: "https://app.iot.vego.sa" });
 * await vego.auth.login("admin@vego.sa", process.env.VEGO_PASSWORD!);
 *
 * const devices = await vego.devices.list({ vendor: "tbit" });
 * await vego.commands.dispatch(devices[0].id, { name: "unlock" });
 *
 * const stream = vego.stream({ kinds: ["location", "alarm"] });
 * for await (const ev of stream) console.log(ev);
 * ```
 */

declare class VegoClient extends VegoClient$1 {
    /** Open a long-lived event stream over the engine's WS endpoint. The
     * returned iterable yields canonical events forever (or until you
     * call ``.close()``); auto-reconnects with exponential backoff. */
    stream(opts?: StreamOptions): EventStream;
}

export { type AlarmEvent, type ApiKeyCreated, type ApiKeyRolePreset, type ApiKeySummary, type ArmAntitheftCommand, type AuthSession, type BatterySwapCommand, type BmsInfoEvent, type CanonicalCommand, type CanonicalEvent, type CommandAck, type CommandAckEvent, type CommandBase, type Device, type DeviceKind, type DeviceSession, type DevicesQuery, type EventBase, type EventKind, type EventStream, type EventsQuery, type FirmwareImage, type ForceUnlockCommand, type FusionLocateCommand, type GeofenceAccCommand, type HeartbeatEvent, type ISODate, type LocateCommand, type LocationEvent, type LockCommand, type LockEvent, type LockExternalCommand, type OtaJob, type PauseRideCommand, type PermissionGroup, type PowerOffCommand, type QueryParamCommand, type RebootCommand, type ResumeRideCommand, type RingCommand, type SetParamCommand, type SimRun, type SimSpawnRequest, type StreamOptions, type TargetMode, type TransportKind, type UUID, type UnlockCommand, type UnlockExternalCommand, VegoClient, type VegoClientOptions, VegoError, type VendorAdapter, type VendorCatalog, type VendorCatalogEntry, type VendorCatalogParameter, type VendorCatalogVoice, type VoicePromptCommand, type Webhook, type WebhookDelivery, openStream };
