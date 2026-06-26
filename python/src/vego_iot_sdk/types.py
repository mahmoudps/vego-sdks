"""Canonical types for the Vego IoT platform.

Mirrors the TypeScript SDK ``types.ts`` field for field. Defined as
:class:`typing.TypedDict` (with ``total=False`` for optional members)
so the SDK never imposes a runtime schema check on the wire payload —
the engine validates everything it sends, and consumers get IDE
autocomplete for free.

Field names match the engine's response shapes verbatim; renames stay
in lock-step across all four official SDKs.
"""

from __future__ import annotations

from typing import Any, Literal, TypedDict

# --- core primitives ------------------------------------------------------

UUID = str
ISODate = str

DeviceKind = Literal[
    "scooter",
    "ebike",
    "horselock",
    "bike",
    "battery",
    "cabinet",
    "unknown",
]
TargetMode = Literal["live", "simulated"]

# Engine `DeviceOut.status` literal — the online-status projection the engine
# computes on every response (engine `device_status.DeviceStatus`).
DeviceStatusLiteral = Literal[
    "online",
    "offline",
    "alarmed",
    "charging",
    "low_battery",
    "never_seen",
    "maintenance",
    str,
]
TransportKind = Literal[
    "tcp",
    "tcp_binary",
    "mqtt",
    "ble",
    "sim_loopback",
]


# --- device --------------------------------------------------------------


TwinFieldStatus = Literal[
    "confirmed",
    "pending",
    "stale",
    "unsupported",
    "not_reported",
    "unknown",
]


class DeviceTwinFieldSource(TypedDict, total=False):
    kind: str
    time: ISODate | None


class DeviceTwinField(TypedDict, total=False):
    value: Any
    status: TwinFieldStatus
    source: DeviceTwinFieldSource | None
    source_kind: str | None
    source_event_id: str | None
    origin: str | None
    reported_at: ISODate | None
    observed_at: ISODate | None
    stale_at: ISODate | None
    confidence: str | None


class DeviceTwinReported(TypedDict, total=False):
    headlight: DeviceTwinField
    rear_light: DeviceTwinField
    locks: dict[str, DeviceTwinField]
    ride_state: DeviceTwinField
    battery: dict[str, Any]
    charging: DeviceTwinField
    signal: dict[str, Any]
    gps: dict[str, Any]
    error: dict[str, Any]


class DeviceTwin(TypedDict, total=False):
    schema_version: int
    reported: DeviceTwinReported
    desired: dict[str, Any]
    delta: dict[str, Any]
    capabilities: dict[str, Any]
    version: int
    last_reported_at: ISODate | None
    last_desired_at: ISODate | None


class Device(TypedDict, total=False):
    id: UUID
    imei: str
    label: str | None
    vendor: str
    adapter_name: str
    device_kind: DeviceKind
    hardware_type: str | None
    target_mode: TargetMode
    last_seen_at: ISODate | None
    # Online/status projection — computed by the engine on every response from
    # the device-status service (engine `DeviceOut`/`device_status`). All
    # optional so older backends stay compatible.
    online: bool
    status: DeviceStatusLiteral
    status_reason: str
    status_checked_at: ISODate | None
    status_age_seconds: int | None
    online_window_seconds: int
    fw_versions: dict[str, str]
    tags: dict[str, Any]
    # Phase B snapshot fields — engine writes them on every persisted event so
    # dashboards don't have to join the events hypertable.
    last_battery_soc: float | None
    last_battery_voltage_v: float | None
    last_lat: float | None
    last_lng: float | None
    last_lock_sta: int | None
    last_charging: bool | None
    last_csq: int | None
    last_error_code: int | None
    last_iot_vpc: int | None
    last_event_time: ISODate | None
    device_twin: DeviceTwin


class DevicesQuery(TypedDict, total=False):
    q: str
    status: str
    vendor: str
    device_kind: DeviceKind
    imei: str
    target_mode: TargetMode
    lifecycle: str
    tag: str
    sort: str
    cursor: str
    offset: int
    limit: int


class DeviceCreate(TypedDict, total=False):
    imei: str
    vendor: str
    adapter_name: str
    device_kind: DeviceKind
    hardware_type: str | None
    target_mode: TargetMode
    lifecycle_state: str
    label: str | None
    tags: dict[str, Any]
    note: str | None


class DeviceSummary(TypedDict, total=False):
    total: int
    online: int
    offline: int
    alarmed: int
    charging: int
    low_battery: int
    maintenance: int
    simulated: int
    live: int
    never_seen: int
    stale: int
    by_vendor: dict[str, int]
    by_kind: dict[str, int]
    by_lifecycle: dict[str, int]


class DeviceSession(TypedDict, total=False):
    id: UUID
    device_id: UUID
    transport: TransportKind
    remote_addr: str | None
    started_at: ISODate
    ended_at: ISODate | None
    bytes_in: int
    bytes_out: int
    reason: str | None


# --- events --------------------------------------------------------------


EventKind = Literal[
    "device_registered",
    "check_in",
    "heartbeat",
    "location",
    "command_ack",
    "lock_event",
    "alarm",
    "bms_info",
    "battery_pack",
    "config_info",
    "device_twin.reported.patch",
    "device_twin.desired.patch",
    "user_behavior",
    "rfid_event",
    "rfid_admin_ack",
    "ble_mac_info",
    "ota_progress",
    "network_event",
    "command.rejected",
    "unknown_topic",
]


class Event(TypedDict, total=False):
    """Generic event envelope. Concrete events add their own ``kind``-typed fields."""

    id: UUID
    device_id: UUID
    kind: EventKind
    time: ISODate
    received_at: ISODate
    payload: dict[str, Any]
    # Common optional fields surfaced by the engine. The full payload still
    # lives under ``payload`` for kinds without a typed shape yet.
    lat: float
    lng: float
    altitude_m: float | None
    speed_kmh: float | None
    heading_deg: float | None
    valid: bool
    source: Literal["gps", "lbs", "wifi"]
    voltage_pct: float | None
    battery_voltage_v: float | None
    csq: int | None
    sys_soc: float | None
    lock_state: int | None
    charging: bool | None
    alarm_type: str
    cleared: bool
    command_id: UUID
    code: int
    detail: str
    operation_id: int | None
    operate: Literal["lock", "unlock"]
    lock_target: Literal["vehicle", "battery", "cable", "helmet", "hub"]
    result: Literal["success", "failure"]
    device_twin: DeviceTwin
    patch: dict[str, Any]
    source_event_kind: str
    source_event_id: str | None
    twin_version: int
    adapter_name: str
    product_slug: str | None
    command_name: str
    reason_code: str
    supported_commands: list[str]
    attempted_payload: dict[str, Any]


CanonicalEvent = Event


class EventsQuery(TypedDict, total=False):
    device_id: UUID
    kind: EventKind
    since: ISODate
    until: ISODate
    limit: int
    offset: int


# --- commands ------------------------------------------------------------


class Command(TypedDict, total=False):
    """Canonical command envelope.

    Every command shares ``name`` (the discriminator) and the optional
    ``idempotency_key`` / ``expects_ack`` knobs; concrete commands add
    their own keys (``user_id``, ``voice_id``, ``values``, …).
    """

    name: str
    idempotency_key: UUID
    expects_ack: bool
    ack_timeout_sec: float
    notes: str | None
    # Common optional payloads for typed pickers.
    user_id: int
    reset_ride_time: bool
    times: int
    voice_id: str | int
    parameters: list[str]
    values: dict[str, str]
    enable: bool
    operation: Literal["unlock", "lock"]
    reason: str
    target: Literal["battery", "cable", "helmet", "hub"]


CanonicalCommand = Command


class CommandAck(TypedDict, total=False):
    status: Literal["queued", "acked", "timeout", "failed"]
    code: int
    detail: str
    correlation_id: UUID
    operation_id: int | None
    latency_ms: float | None


CommandSupportState = Literal["supported", "partial", "blocked", "deferred"]
CommandAckPolicy = Literal["adapter_default", "requires_ack", "fire_and_forget"]


class CommandMatrixEntry(TypedDict, total=False):
    name: str
    capability: str
    support: CommandSupportState
    transports: list[TransportKind]
    ack_policy: CommandAckPolicy
    payload_constraints: dict[str, Any]
    dangerous: bool
    source_ref: str | None
    notes: str | None
    company: str
    product_slug: str
    device_kind: DeviceKind
    adapter_name: str


class CommandMatrixResponse(TypedDict, total=False):
    data: list[CommandMatrixEntry]
    meta: dict[str, Any]


# --- vendors -------------------------------------------------------------


class VendorAdapter(TypedDict, total=False):
    name: str
    vendor: str
    description: str
    package: str
    version: str
    capabilities: list[str]
    transports: list[TransportKind]
    device_kinds: list[DeviceKind]
    command_matrix: list[CommandMatrixEntry]


class VendorCatalogVoice(TypedDict):
    id: int
    name: str
    label: str


class VendorCatalogParameter(TypedDict):
    name: str
    kind: str
    scope: str
    label: str


class VendorCatalogEntry(TypedDict):
    id: int
    name: str
    label: str


class VendorCatalog(TypedDict, total=False):
    voices: list[VendorCatalogVoice]
    parameters: list[VendorCatalogParameter]
    remote_control: list[VendorCatalogEntry]
    alarms: list[VendorCatalogEntry]
    auto_events: list[VendorCatalogEntry]


# --- auth ----------------------------------------------------------------


class AuthSession(TypedDict):
    access_token: str
    role: str
    email: str


# --- ota -----------------------------------------------------------------


class FirmwareImage(TypedDict, total=False):
    id: UUID
    vendor: str
    hardware_type: str
    version: str
    size_bytes: int
    checksum_sha256: str | None
    uploaded_at: ISODate
    notes: str | None


class OtaJob(TypedDict, total=False):
    id: UUID
    firmware_image_id: UUID
    device_id: UUID
    state: Literal["pending", "in_progress", "completed", "failed", "cancelled"]
    update_type: str
    bytes_done: int
    bytes_total: int
    started_at: ISODate
    finished_at: ISODate | None
    last_error: str | None


OtaCampaignStatus = Literal[
    "draft",
    "running",
    "paused",
    "completed",
    "aborted",
    "rolled_back",
]


class OtaCampaign(TypedDict, total=False):
    id: UUID
    name: str
    firmware_image_id: UUID
    target_filter: dict[str, Any]
    rollout_policy: dict[str, Any]
    status: OtaCampaignStatus
    devices_total: int
    devices_completed: int
    devices_failed: int
    started_at: ISODate | None
    completed_at: ISODate | None
    paused_at: ISODate | None
    rolled_back_at: ISODate | None
    created_at: ISODate | None


# --- admin / api keys ----------------------------------------------------


class ApiKeySummary(TypedDict, total=False):
    id: UUID
    name: str
    prefix: str
    scopes: list[str]
    role: str
    created_at: ISODate
    last_used_at: ISODate | None
    expires_at: ISODate | None
    revoked_at: ISODate | None


class ApiKey(ApiKeySummary, total=False):
    """Returned by ``POST /admin/api-keys`` — full token visible only at creation time."""

    token: str


class ApiKeyRolePreset(TypedDict):
    key: str
    label: str
    description: str
    scopes: list[str]


class PermissionGroup(TypedDict):
    key: str
    label: str
    scopes: list[str]


# --- webhooks ------------------------------------------------------------


class Webhook(TypedDict, total=False):
    id: UUID
    name: str
    url: str
    event_filter: list[str]
    secret: str
    active: bool
    created_at: ISODate
    last_delivery_at: ISODate | None
    last_status_code: int | None


class WebhookDelivery(TypedDict, total=False):
    id: UUID
    webhook_id: UUID
    event_kind: str
    attempt: int
    status_code: int | None
    duration_ms: float | None
    error: str | None
    delivered_at: ISODate


# --- simulators ---------------------------------------------------------


class SimRun(TypedDict, total=False):
    id: str
    pid: int
    running: bool
    exit_code: int | None
    started_at: ISODate
    vendor: str
    transport: str
    kind: str
    count: int
    command: str


class SimSpawnRequest(TypedDict, total=False):
    vendor: str
    transport: str
    kind: str
    count: int
    bbox: tuple[float, float, float, float]
    scenario: str
    engine_host: str
    tcp_port: int
    mqtt_port: int


# --- operators / tenants / me -------------------------------------------


class Operator(TypedDict, total=False):
    id: UUID
    email: str
    role: str
    full_name: str | None
    locale: str
    created_at: ISODate
    last_login_at: ISODate | None


class Tenant(TypedDict, total=False):
    id: UUID
    slug: str
    name: str
    quota: dict[str, int]
    usage: dict[str, int]
    note: str


class MeOut(TypedDict, total=False):
    sub: str
    type: str
    role: str | None
    scopes: list[str]
    name: str | None
    email: str | None
    now: ISODate


class AuditRow(TypedDict, total=False):
    id: UUID | None
    time: ISODate | None
    actor_id: str | None
    action: str
    target_type: str
    target_id: str
    payload: dict[str, Any]


# --- reports / maintenance / geofences / products -----------------------


class ReportParamDef(TypedDict):
    name: str
    type: str
    required: bool


class Report(TypedDict, total=False):
    id: str
    title: str
    description: str
    params: list[ReportParamDef]


MaintenanceStatus = Literal["open", "in_progress", "closed"]


class MaintenanceTask(TypedDict, total=False):
    id: UUID
    device_id: UUID
    status: MaintenanceStatus
    reason: str
    scheduled_for: ISODate | None
    opened_at: ISODate
    closed_at: ISODate | None
    notes: str | None
    opened_by: str | None


class Geofence(TypedDict, total=False):
    id: UUID
    name: str
    polygon: dict[str, Any]
    tags: dict[str, Any]
    created_at: ISODate | None


ProductLifecycle = Literal["proposed", "active", "deprecated", "retired"]
DataClassification = Literal["public", "internal", "confidential"]


class Product(TypedDict, total=False):
    slug: str
    company: str
    product: str
    display_name: str
    description: str
    device_kind: str
    hardware_type_codes: list[str]
    twin_visual: str | None
    lifecycle_state: ProductLifecycle
    successor_product: str | None
    data_classification: DataClassification
    retention_days: int | None
    capabilities: list[str]
    command_matrix: list[CommandMatrixEntry]
    bindings: list[dict[str, Any]]
    smart_rules: list[dict[str, Any]]
    docs: list[dict[str, Any]]
    notes: str


# --- notifications ------------------------------------------------------


NotificationKind = Literal["alarm", "insight"]
NotificationSeverity = Literal["info", "warn", "critical"]


class NotificationItem(TypedDict, total=False):
    id: UUID
    kind: NotificationKind
    severity: NotificationSeverity
    occurred_at: ISODate
    message_key: str
    device_id: UUID
    payload: dict[str, Any]


class NotificationAck(TypedDict, total=False):
    id: UUID
    user_id: str
    event_id: UUID
    kind: str
    device_id: UUID | None
    acked_at: ISODate
    dismissed_at: ISODate | None


__all__ = [
    "UUID",
    "ApiKey",
    "ApiKeyRolePreset",
    "ApiKeySummary",
    "AuditRow",
    "AuthSession",
    "CanonicalCommand",
    "CanonicalEvent",
    "Command",
    "CommandAck",
    "CommandAckPolicy",
    "CommandMatrixEntry",
    "CommandMatrixResponse",
    "CommandSupportState",
    "DataClassification",
    "Device",
    "DeviceCreate",
    "DeviceKind",
    "DeviceSession",
    "DeviceStatusLiteral",
    "DeviceSummary",
    "DeviceTwin",
    "DeviceTwinField",
    "DeviceTwinFieldSource",
    "DeviceTwinReported",
    "DevicesQuery",
    "Event",
    "EventKind",
    "EventsQuery",
    "FirmwareImage",
    "Geofence",
    "ISODate",
    "MaintenanceStatus",
    "MaintenanceTask",
    "MeOut",
    "NotificationAck",
    "NotificationItem",
    "NotificationKind",
    "NotificationSeverity",
    "Operator",
    "OtaCampaign",
    "OtaCampaignStatus",
    "OtaJob",
    "PermissionGroup",
    "Product",
    "ProductLifecycle",
    "Report",
    "ReportParamDef",
    "SimRun",
    "SimSpawnRequest",
    "TargetMode",
    "Tenant",
    "TransportKind",
    "TwinFieldStatus",
    "VendorAdapter",
    "VendorCatalog",
    "VendorCatalogEntry",
    "VendorCatalogParameter",
    "VendorCatalogVoice",
    "Webhook",
    "WebhookDelivery",
]
