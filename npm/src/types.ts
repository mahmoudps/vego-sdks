/**
 * Canonical types for the Vego IoT Engine — kept loose where the engine
 * itself uses ``dict | None`` so the SDK stays useful without a code-gen
 * step on every event-schema tweak.
 *
 * Field names mirror the engine's Pydantic models. When the wire schema
 * changes, run the upstream `pytest tests/unit/codec/test_canonical.py`
 * suite to detect drift, then bump the SDK version.
 */

// ---- core primitives -----------------------------------------------------

export type UUID = string;
export type ISODate = string;
export type DeviceKind =
  | "scooter"
  | "ebike"
  | "horselock"
  | "bike"
  | "battery"
  | "cabinet"
  | "unknown";
export type TargetMode = "live" | "simulated";
export type TransportKind =
  | "tcp"           // Omni V2.0.7 LF-framed ASCII
  | "tcp_binary"    // TBIT V1.0.3 0xAAAA framing
  | "mqtt"
  | "ble"
  | "sim_loopback";

// ---- device --------------------------------------------------------------

export type TwinFieldStatus =
  | "confirmed"
  | "pending"
  | "stale"
  | "unsupported"
  | "not_reported"
  | "unknown";

export interface DeviceTwinFieldSource {
  kind: EventKind | string;
  time: ISODate | null;
}

export interface DeviceTwinField<T> {
  value: T;
  status?: TwinFieldStatus;
  source: DeviceTwinFieldSource | null;
  source_kind?: string | null;
  source_event_id?: string | null;
  origin?: string | null;
  reported_at?: ISODate | null;
  observed_at?: ISODate | null;
  stale_at?: ISODate | null;
  confidence?: string | null;
}

export interface DeviceTwinReported {
  headlight?: DeviceTwinField<"unknown" | "off" | "on" | "flash" | string>;
  rear_light?: DeviceTwinField<"unknown" | "off" | "on" | "flash" | string>;
  locks?: Record<string, DeviceTwinField<"unknown" | "locked" | "unlocked" | string>>;
  ride_state?: DeviceTwinField<"unknown" | "parked" | "riding" | string>;
  battery?: {
    soc_pct?: number | null;
    voltage_v?: number | null;
    status?: TwinFieldStatus;
    source?: DeviceTwinFieldSource | null;
    reported_at?: ISODate | null;
    stale_at?: ISODate | null;
  };
  charging?: DeviceTwinField<boolean | null>;
  signal?: {
    csq?: number | null;
    status?: TwinFieldStatus;
    source?: DeviceTwinFieldSource | null;
    reported_at?: ISODate | null;
    stale_at?: ISODate | null;
  };
  gps?: {
    lat?: number | null;
    lng?: number | null;
    gps_count?: number | null;
    hdop?: number | null;
    speed_kmh?: number | null;
    heading_deg?: number | null;
    status?: TwinFieldStatus;
    source?: DeviceTwinFieldSource | null;
    reported_at?: ISODate | null;
    stale_at?: ISODate | null;
  };
  error?: {
    code?: number | null;
    active?: boolean;
    alarm_type?: string | null;
    status?: TwinFieldStatus;
    source?: DeviceTwinFieldSource | null;
    reported_at?: ISODate | null;
    stale_at?: ISODate | null;
  };
  [key: string]: unknown;
}

export interface DeviceTwin {
  schema_version: number;
  reported: DeviceTwinReported;
  desired: Record<string, unknown>;
  delta: Record<string, unknown>;
  capabilities: {
    commands?: string[];
    components?: Record<string, string>;
    [key: string]: unknown;
  };
  version: number;
  last_reported_at?: ISODate | null;
  last_desired_at?: ISODate | null;
}

/** Engine `DeviceOut.status` literal — the online-status projection the
 *  engine computes on every response (engine `device_status.DeviceStatus`). */
export type DeviceStatusLiteral =
  | "online"
  | "offline"
  | "alarmed"
  | "charging"
  | "low_battery"
  | "never_seen"
  | "maintenance"
  | (string & {});

export interface Device {
  id: UUID;
  imei: string;
  label: string | null;
  vendor: string;
  adapter_name: string;
  device_kind: DeviceKind;
  hardware_type: string | null;
  target_mode: TargetMode;
  last_seen_at: ISODate | null;
  // Online/status projection — computed by the engine on every response from
  // the device-status service (engine `DeviceOut`/`device_status`). All
  // optional so older backends stay compatible.
  online?: boolean;
  status?: DeviceStatusLiteral;
  status_reason?: string;
  status_checked_at?: ISODate | null;
  status_age_seconds?: number | null;
  online_window_seconds?: number;
  fw_versions: Record<string, string>;
  tags: Record<string, unknown>;
  // Phase B snapshot fields — engine writes them on every persisted event so
  // dashboards don't have to join the events hypertable.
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
  /** Durable Device Twin projection, shared by REST, WebSocket, webhooks, and SDKs. */
  device_twin?: DeviceTwin;
}

export interface DevicesQuery {
  q?: string;
  status?: "online" | "offline" | "alarmed" | "charging" | "low_battery" | "never_seen" | "maintenance" | string;
  vendor?: string;
  device_kind?: DeviceKind;
  imei?: string;
  target_mode?: TargetMode;
  lifecycle?: string;
  tag?: string;
  sort?: string;
  /** Opaque cursor returned by the API. Engine caps `limit` at 500. */
  cursor?: string;
  /** Back-compat offset alias; prefer `cursor` for new code. */
  offset?: number;
  limit?: number;
}

export interface DeviceCreate {
  imei: string;
  vendor?: string;
  adapter_name?: string;
  device_kind?: DeviceKind;
  hardware_type?: string | null;
  target_mode?: TargetMode;
  lifecycle_state?: string;
  label?: string | null;
  tags?: Record<string, unknown>;
  note?: string | null;
}

export interface DeviceSummary {
  total: number;
  online: number;
  offline: number;
  alarmed: number;
  charging: number;
  low_battery: number;
  maintenance: number;
  simulated: number;
  live: number;
  never_seen: number;
  stale: number;
  by_vendor: Record<string, number>;
  by_kind: Record<string, number>;
  by_lifecycle: Record<string, number>;
}

// ---- events --------------------------------------------------------------

export type EventKind =
  | "device_registered"
  | "check_in"
  | "heartbeat"
  | "location"
  | "command_ack"
  | "lock_event"
  | "alarm"
  | "bms_info"
  | "battery_pack"
  | "config_info"
  | "device_twin.reported.patch"
  | "device_twin.desired.patch"
  | "user_behavior"
  | "rfid_event"
  | "rfid_admin_ack"
  | "ble_mac_info"
  | "ota_progress"
  | "network_event"
  | "command.rejected"
  | "unknown_topic";

/** Discriminated event envelope — every event has a ``kind`` field plus
 * its own typed payload. The SDK exposes both the discriminated union and
 * a generic ``Event`` alias for callers that don't want to narrow. */
export interface EventBase {
  id?: UUID;
  device_id: UUID;
  kind: EventKind;
  time?: ISODate;
  received_at?: ISODate;
  payload?: Record<string, unknown>;
}

export interface LocationEvent extends EventBase {
  kind: "location";
  lat: number;
  lng: number;
  altitude_m?: number | null;
  speed_kmh?: number | null;
  heading_deg?: number | null;
  valid: boolean;
  source: "gps" | "lbs" | "wifi";
}

export interface HeartbeatEvent extends EventBase {
  kind: "heartbeat";
  voltage_pct?: number | null;
  battery_voltage_v?: number | null;
  csq?: number | null;
  sys_soc?: number | null;
  lock_state?: number | null;
  charging?: boolean | null;
}

export interface AlarmEvent extends EventBase {
  kind: "alarm";
  alarm_type: string;
  cleared?: boolean;
}

export interface CommandAckEvent extends EventBase {
  kind: "command_ack";
  command_id: UUID;
  code: number;
  detail?: string;
  operation_id?: number | null;
}

export interface CommandRejectedEvent extends EventBase {
  kind: "command.rejected";
  adapter_name: string;
  product_slug?: string | null;
  command_name: string;
  reason_code:
    | "command_not_supported_for_product"
    | "command_variant_unsupported"
    | "transport_not_allowed_for_command"
    | string;
  detail: string;
  supported_commands: string[];
  attempted_payload?: Record<string, unknown>;
}

export interface LockEvent extends EventBase {
  kind: "lock_event";
  operate: "lock" | "unlock";
  lock_target: "vehicle" | "battery" | "cable" | "helmet" | "hub";
  result: "success" | "failure";
}

export interface BmsInfoEvent extends EventBase {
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

export interface DeviceTwinReportedEvent extends EventBase {
  kind: "device_twin.reported.patch";
  device_twin: DeviceTwin;
  patch: Partial<DeviceTwinReported>;
  source_event_kind: EventKind | string;
  source_event_id?: string | null;
  twin_version: number;
}

export type CanonicalEvent =
  | LocationEvent
  | HeartbeatEvent
  | AlarmEvent
  | CommandAckEvent
  | CommandRejectedEvent
  | LockEvent
  | BmsInfoEvent
  | DeviceTwinReportedEvent
  | EventBase;        // fallback for kinds without a typed shape yet

export interface EventsQuery {
  device_id?: UUID;
  kind?: EventKind;
  since?: ISODate;
  until?: ISODate;
  limit?: number;
  offset?: number;
}

// ---- commands ------------------------------------------------------------

/** Every canonical command shares this envelope; concrete commands add
 * their own fields. The discriminator is ``name``. */
export interface CommandBase {
  name: string;
  idempotency_key?: UUID;
  expects_ack?: boolean;
  ack_timeout_sec?: number;
  notes?: string | null;
}

export interface UnlockCommand extends CommandBase {
  name: "unlock";
  user_id?: number;
  reset_ride_time?: boolean;
}

export interface LockCommand extends CommandBase { name: "lock" }
export interface LocateCommand extends CommandBase { name: "locate" }
export type ExternalLockTarget = "battery" | "cable" | "helmet" | "hub";
export type ExternalStateTarget = ExternalLockTarget | "oc33_cable";
export type FirmwareTarget = "iot" | "cable_lock" | "ble" | "ecu";
export type LightState = "off" | "on" | "flash";

export interface RingCommand extends CommandBase { name: "ring"; times?: number }
export interface PowerOffCommand extends CommandBase { name: "power_off" }
export interface RebootCommand extends CommandBase { name: "reboot" }
export interface QueryExternalStateCommand extends CommandBase {
  name: "query_external_state";
  target: ExternalStateTarget;
}
export interface WifiLocateCommand extends CommandBase {
  name: "wifi_locate";
  mode?: 0 | 1 | 2 | 3;
  scan_seconds?: number;
}
export interface SetTrackingCommand extends CommandBase {
  name: "set_tracking";
  tracking_enabled?: boolean;
  lock_interval_sec?: number;
  unlock_interval_sec?: number;
  backup_interval_sec?: number;
  period_pos_gap_min?: number;
}
export interface GetStatusCommand extends CommandBase { name: "get_status" }
export interface GetFirmwareCommand extends CommandBase {
  name: "get_firmware";
  target?: FirmwareTarget;
}
export interface GetIccidCommand extends CommandBase { name: "get_iccid" }
export interface GetBleMacCommand extends CommandBase { name: "get_ble_mac" }
export interface SetBleKeyCommand extends CommandBase {
  name: "set_ble_key";
  key: string;
}
export interface SetBleNameCommand extends CommandBase {
  name: "set_ble_name";
  ble_name: string;
}
export interface SetAudioCommand extends CommandBase {
  name: "set_audio";
  enable?: boolean;
  volume?: number;
  mask?: string;
}
export interface SetHeartbeatCommand extends CommandBase {
  name: "set_heartbeat";
  interval_sec?: number;
}
export interface SetNetworkCommand extends CommandBase {
  name: "set_network";
  server_addr: string;
  server_port: number;
  apn_name?: string;
  apn_user?: string;
  apn_password?: string;
  login_name?: string;
  login_password?: string;
}
export interface SetGlobalCommand extends CommandBase {
  name: "set_global";
  unlock_report_enable?: boolean;
  unlock_report_gap_sec?: number;
  movement_alarm_enable?: boolean;
  movement_sensitivity?: 1 | 2 | 3;
  geofence_enable?: boolean;
  geofence_unlock_only?: boolean;
  beacon_scan_enable?: boolean;
}
export interface SetEcuCommand extends CommandBase {
  name: "set_ecu";
  speed_mode?: 1 | 2 | 3;
  low_speed_kmh?: number;
  mid_speed_kmh?: number;
  high_speed_kmh?: number;
  imperial_units?: boolean;
  cruise_control?: boolean;
  assist_enable?: boolean;
  climb_enable?: boolean;
  lock_motor?: boolean;
  shift_gears?: boolean;
  control_led?: boolean;
  startup_mode?: 0 | 1 | 2;
  qrcode?: string | null;
}
export interface VoicePromptCommand extends CommandBase {
  name: "voice_prompt";
  voice_id: string | number;
}
export interface SetLedCommand extends CommandBase {
  name: "set_led";
  head_light?: LightState;
  rear_light?: LightState;
}
export interface SetRfidCommand extends CommandBase {
  name: "set_rfid";
  operation: "add_by_id" | "add_by_swipe" | "delete" | "delete_all" | "disable";
  enable_reader?: boolean;
  card_id?: string | null;
}
export interface TransparentCommand extends CommandBase {
  name: "transparent";
  dst_id: string;
  cmd?: string | null;
  index: string;
  sub_index?: string | null;
  rw_flag?: 0 | 1;
  payload_hex?: string;
}
export interface IotCfgResetCommand extends CommandBase { name: "iot_cfg_reset" }
export interface MoveVehicleCommand extends CommandBase {
  name: "move_vehicle";
  enable?: boolean;
}
export interface BeaconValidateCommand extends CommandBase {
  name: "beacon_validate";
  result?: "valid" | "invalid_mac" | "time_error" | "rescan" | "stop";
}
export interface QueryBeaconsCommand extends CommandBase { name: "query_beacons" }
export interface OtaStartCommand extends CommandBase {
  name: "ota_start";
  firmware_image_id: UUID;
  update_type?: "iot" | "ecu" | "ble" | "bms" | "battery_lock" | "cable_lock" | "helmet_lock" | "hub_lock";
  sub_type?: number;
  timeout_sec?: number;
  firmware_url?: string | null;
  checksum?: string | null;
}
export interface OtaStopCommand extends CommandBase { name: "ota_stop" }
export interface RfidAdminCardCommand extends CommandBase {
  name: "rfid_admin_card";
  operation: "set" | "query" | "remove";
  card_id?: string | null;
}
export interface QueryParamCommand extends CommandBase {
  name: "query_param";
  parameters: string[];
}
export interface SetParamCommand extends CommandBase {
  name: "set_param";
  values: Record<string, string>;
}
export interface GeofenceAccCommand extends CommandBase {
  name: "geofence_acc";
  enable: boolean;
}
export interface BatterySwapCommand extends CommandBase {
  name: "battery_swap";
  operation: "unlock" | "lock";
}
export interface PauseRideCommand extends CommandBase { name: "pause_ride" }
export interface ResumeRideCommand extends CommandBase { name: "resume_ride" }
export interface ForceUnlockCommand extends CommandBase {
  name: "force_unlock";
  reason: string;
}
export interface ArmAntitheftCommand extends CommandBase { name: "arm_antitheft" }
export interface FusionLocateCommand extends CommandBase { name: "fusion_locate" }
export interface UnlockExternalCommand extends CommandBase {
  name: "unlock_external";
  target: ExternalLockTarget;
}
export interface LockExternalCommand extends CommandBase {
  name: "lock_external";
  target: ExternalLockTarget;
}
export interface CabinetOpenSlotCommand extends CommandBase {
  name: "cabinet_open_slot";
  slot: number;
  open_type?: number;
}
export interface CabinetQuerySlotsCommand extends CommandBase {
  name: "cabinet_query_slots";
  realtime?: boolean;
  slot?: number;
}
export interface CabinetRebootCommand extends CommandBase {
  name: "cabinet_reboot";
}
export interface CabinetEnableSlotCommand extends CommandBase {
  name: "cabinet_enable_slot";
  slot: number;
}
export interface CabinetLockSlotCommand extends CommandBase {
  name: "cabinet_lock_slot";
  slot: number;
}
export interface CabinetChargeSlotCommand extends CommandBase {
  name: "cabinet_charge_slot";
  slot: number;
}
export interface CabinetStopChargeCommand extends CommandBase {
  name: "cabinet_stop_charge";
  slot: number;
}
export interface CabinetQueryBmsCommand extends CommandBase {
  name: "cabinet_query_bms";
  slot: number;
}
export interface ChargerStartCommand extends CommandBase {
  name: "charger_start";
  port: number;
}
export interface ChargerStopCommand extends CommandBase {
  name: "charger_stop";
  port: number;
}
export interface ChargerQueryPortsCommand extends CommandBase {
  name: "charger_query_ports";
}
export interface ChargerResetCommand extends CommandBase {
  name: "charger_reset";
}

export type CanonicalCommand =
  | UnlockCommand | LockCommand | UnlockExternalCommand | LockExternalCommand
  | QueryExternalStateCommand | LocateCommand | WifiLocateCommand
  | SetTrackingCommand | RingCommand | GetStatusCommand | GetFirmwareCommand
  | GetIccidCommand | GetBleMacCommand | SetBleKeyCommand | SetBleNameCommand
  | SetAudioCommand | SetHeartbeatCommand | SetNetworkCommand | SetGlobalCommand
  | SetEcuCommand | SetLedCommand | SetRfidCommand | PowerOffCommand | RebootCommand
  | TransparentCommand | IotCfgResetCommand | MoveVehicleCommand
  | BeaconValidateCommand | QueryBeaconsCommand | OtaStartCommand | OtaStopCommand
  | RfidAdminCardCommand | VoicePromptCommand | QueryParamCommand | SetParamCommand
  | GeofenceAccCommand | BatterySwapCommand
  | PauseRideCommand | ResumeRideCommand | ForceUnlockCommand
  | ArmAntitheftCommand | FusionLocateCommand
  | CabinetOpenSlotCommand | CabinetQuerySlotsCommand | CabinetRebootCommand
  | CabinetEnableSlotCommand | CabinetLockSlotCommand | CabinetChargeSlotCommand
  | CabinetStopChargeCommand | CabinetQueryBmsCommand
  | ChargerStartCommand | ChargerStopCommand | ChargerQueryPortsCommand
  | ChargerResetCommand
  // Fallback so callers can dispatch any future command without a SDK bump.
  | (CommandBase & Record<string, unknown>);

export interface CommandAck {
  status: "queued" | "acked" | "timeout" | "failed";
  code?: number;
  detail?: string;
  correlation_id?: UUID;
  operation_id?: number | null;
  latency_ms?: number | null;
}

export type CommandSupportState = "supported" | "partial" | "blocked" | "deferred";
export type CommandAckPolicy = "adapter_default" | "requires_ack" | "fire_and_forget";

export interface CommandMatrixEntry {
  name: string;
  capability: string;
  support: CommandSupportState;
  transports: TransportKind[];
  ack_policy: CommandAckPolicy;
  payload_constraints: Record<string, unknown>;
  dangerous: boolean;
  source_ref?: string | null;
  notes?: string | null;
  company?: string | null;
  product_slug: string;
  device_kind?: DeviceKind | string | null;
  adapter_name?: string;
}

export interface CommandMatrixResponse {
  data: CommandMatrixEntry[];
  meta: {
    device_id?: UUID | null;
    adapter_name?: string | null;
    product_slug?: string | null;
    include_blocked: boolean;
    total: number;
  };
}

// ---- vendors -------------------------------------------------------------

export interface VendorAdapter {
  name: string;
  vendor: string;
  description: string;
  package: string;
  version: string;
  capabilities: string[];
  transports: TransportKind[];
  device_kinds: DeviceKind[];
  command_matrix?: CommandMatrixEntry[];
}

export interface VendorCatalogVoice { id: number; name: string; label: string }
export interface VendorCatalogParameter {
  name: string;
  kind: string;
  scope: string;
  label: string;
}
export interface VendorCatalogEntry { id: number; name: string; label: string }

export interface VendorCatalog {
  voices?: VendorCatalogVoice[];
  parameters?: VendorCatalogParameter[];
  remote_control?: VendorCatalogEntry[];
  alarms?: VendorCatalogEntry[];
  auto_events?: VendorCatalogEntry[];
}

// ---- auth ----------------------------------------------------------------

export interface AuthSession {
  access_token: string;
  role: string;
  email: string;
}

// ---- ota ----------------------------------------------------------------

export interface FirmwareImage {
  id: UUID;
  vendor: string;
  hardware_type: string;
  version: string;
  size_bytes: number;
  checksum_sha256: string | null;
  uploaded_at: ISODate;
  notes?: string | null;
}

export interface OtaJob {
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

// ---- simulators ---------------------------------------------------------

export interface SimRun {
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

export interface SimSpawnRequest {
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

// ---- admin --------------------------------------------------------------

export interface ApiKeySummary {
  id: UUID;
  name: string;
  prefix: string;                  // "vego_iot_AbCd"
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
export interface ApiKeyCreated extends ApiKeySummary {
  token: string;                   // full `vego_iot_…` string — copy now
}

/** One entry in the role catalogue returned by
 * `GET /admin/api-keys/roles`. Use these to render a curated role
 * picker in your own admin UI; falling back to `permissions` for the
 * grouped fine-tuning view. */
export interface ApiKeyRolePreset {
  key: string;
  label: string;
  description: string;
  scopes: string[];
}

/** Permission groups (resource-organised view of the scope catalogue)
 * from `GET /admin/api-keys/permissions`. */
export interface PermissionGroup {
  key: string;
  label: string;
  scopes: string[];
}

export interface Webhook {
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

export interface WebhookDelivery {
  id: UUID;
  webhook_id: UUID;
  event_kind: string;
  attempt: number;
  status_code: number | null;
  duration_ms: number | null;
  error: string | null;
  delivered_at: ISODate;
}

export interface DeviceSession {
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

// ---- errors --------------------------------------------------------------

export class VegoError extends Error {
  readonly status: number;
  readonly detail: string;
  readonly body: unknown;
  constructor(status: number, detail: string, body?: unknown) {
    super(`Vego API error ${status}: ${detail}`);
    this.status = status;
    this.detail = detail;
    this.body = body;
  }
}
