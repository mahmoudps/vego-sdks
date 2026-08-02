/**
 * REST client — wraps every documented `/api/v1/*` endpoint behind typed
 * resource modules. Uses the native `fetch` API so the package runs in
 * browsers, Node 18+, Deno, Bun, and Cloudflare Workers without any
 * transitive dependency.
 */

import type {
  ApiKeyCreated,
  ApiKeyRolePreset,
  ApiKeySummary,
  AuthSession,
  PermissionGroup,
  CanonicalCommand,
  CanonicalEvent,
  CommandAck,
  CommandMatrixEntry,
  CommandMatrixResponse,
  Device,
  DeviceCreate,
  DeviceTwin,
  DeviceSession,
  DeviceSummary,
  DevicesQuery,
  ExternalStateTarget,
  EventsQuery,
  FirmwareTarget,
  FirmwareImage,
  LightState,
  LockExternalCommand,
  OtaStartCommand,
  OtaJob,
  SimRun,
  SimSpawnRequest,
  UnlockExternalCommand,
  UnlockCommand,
  UUID,
  VendorAdapter,
  VendorCatalog,
  Webhook,
  WebhookDelivery,
} from "./types.js";
import { VegoError } from "./types.js";
import { AuditResource } from "./resources/audit.js";
import { GeofencesResource } from "./resources/geofences.js";
import { MaintenanceResource } from "./resources/maintenance.js";
import { MeResource } from "./resources/me.js";
import { NotificationsResource } from "./resources/notifications.js";
import { OperatorsResource } from "./resources/operators.js";
import { OtaCampaignsResource } from "./resources/ota-campaigns.js";
import { ProductsResource } from "./resources/products.js";
import { ReportsResource } from "./resources/reports.js";
import { TenantsResource } from "./resources/tenants.js";

export interface VegoClientOptions {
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
  onResponse?: (req: { method: string; url: string }, res: Response) => void;
}

export type CommandDispatchOptions = {
  transport?: "tcp" | "tcp_binary" | "mqtt" | "ble";
};

export class VegoClient {
  readonly baseUrl: string;
  private _token: string | undefined;
  private readonly timeoutMs: number;
  private readonly _fetch: typeof fetch;
  private readonly onResponse?: VegoClientOptions["onResponse"];

  readonly auth: AuthResource;
  readonly devices: DevicesResource;
  readonly commands: CommandsResource;
  readonly events: EventsResource;
  readonly vendors: VendorsResource;
  readonly health: HealthResource;
  readonly ota: OtaResource;
  readonly otaCampaigns: OtaCampaignsResource;
  readonly simulators: SimulatorsResource;
  readonly status: StatusResource;
  readonly admin: AdminResource;
  readonly audit: AuditResource;
  readonly geofences: GeofencesResource;
  readonly maintenance: MaintenanceResource;
  readonly me: MeResource;
  readonly notifications: NotificationsResource;
  readonly operators: OperatorsResource;
  readonly products: ProductsResource;
  readonly reports: ReportsResource;
  readonly tenants: TenantsResource;

  constructor(opts: VegoClientOptions) {
    if (!opts.baseUrl) throw new Error("VegoClient: baseUrl is required");
    if (opts.token && opts.apiKey) {
      throw new Error("VegoClient: pass either `token` (JWT) or `apiKey`, not both");
    }
    this.baseUrl = opts.baseUrl.replace(/\/+$/, "");
    this._token = opts.token ?? opts.apiKey;
    this.timeoutMs = opts.timeoutMs ?? 15_000;
    this._fetch = opts.fetch ?? fetch.bind(globalThis);
    this.onResponse = opts.onResponse;

    this.auth = new AuthResource(this);
    this.devices = new DevicesResource(this);
    this.commands = new CommandsResource(this);
    this.events = new EventsResource(this);
    this.vendors = new VendorsResource(this);
    this.health = new HealthResource(this);
    this.ota = new OtaResource(this);
    this.otaCampaigns = new OtaCampaignsResource(this);
    this.simulators = new SimulatorsResource(this);
    this.status = new StatusResource(this);
    this.admin = new AdminResource(this);
    this.audit = new AuditResource(this);
    this.geofences = new GeofencesResource(this);
    this.maintenance = new MaintenanceResource(this);
    this.me = new MeResource(this);
    this.notifications = new NotificationsResource(this);
    this.operators = new OperatorsResource(this);
    this.products = new ProductsResource(this);
    this.reports = new ReportsResource(this);
    this.tenants = new TenantsResource(this);
  }

  /** Currently-set JWT, if any. Returned untouched (no escaping). */
  get token(): string | undefined { return this._token; }
  setToken(token: string | undefined): void { this._token = token; }

  /** Low-level request helper — exposed so callers can hit not-yet-typed
   * endpoints without dropping out of the SDK.
   *
   * Pass ``bodyRaw: true`` to send ``body`` as-is (e.g. a FormData for
   * multipart uploads); otherwise the body is JSON-stringified and
   * ``Content-Type: application/json`` is forced. */
  async request<T>(method: string, path: string, opts: {
    query?: Record<string, unknown>;
    body?: unknown;
    bodyRaw?: boolean;
    headers?: Record<string, string>;
  } = {}): Promise<T> {
    const url = new URL(this.baseUrl + path);
    if (opts.query) {
      for (const [k, v] of Object.entries(opts.query)) {
        if (v === undefined || v === null) continue;
        url.searchParams.set(k, String(v));
      }
    }
    const headers: Record<string, string> = {
      "Accept": "application/json",
      ...(opts.headers ?? {}),
    };
    if (this._token) headers["Authorization"] = `Bearer ${this._token}`;
    if (opts.body !== undefined && !opts.bodyRaw) {
      headers["Content-Type"] = "application/json";
    }

    let bodyToSend: BodyInit | undefined;
    if (opts.body !== undefined) {
      bodyToSend = opts.bodyRaw
        ? (opts.body as BodyInit)
        : JSON.stringify(opts.body);
    }

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), this.timeoutMs);
    let res: Response;
    try {
      res = await this._fetch(url.toString(), {
        method,
        headers,
        body: bodyToSend,
        signal: ctrl.signal,
      });
    } finally {
      clearTimeout(timer);
    }
    this.onResponse?.({ method, url: url.toString() }, res);

    if (res.status === 204) return undefined as unknown as T;
    const ct = res.headers.get("content-type") ?? "";
    const data: unknown = ct.includes("json") ? await res.json() : await res.text();
    if (!res.ok) {
      const detail = errorDetail(data, res.statusText);
      throw new VegoError(res.status, detail, data);
    }
    return data as T;
  }
}

// ---- resource modules ----------------------------------------------------

class AuthResource {
  constructor(private readonly c: VegoClient) {}

  /** POST /api/v1/auth/login — accepts email + password, returns a JWT.
   * Also persists the token on the client so subsequent calls are
   * authenticated; pass ``{ persist: false }`` to opt out. */
  async login(email: string, password: string, opts: { persist?: boolean } = {}): Promise<AuthSession> {
    const out = await this.c.request<AuthSession>("POST", "/api/v1/auth/login", {
      body: { email, password },
    });
    if (opts.persist !== false) this.c.setToken(out.access_token);
    return out;
  }

  async me(): Promise<Record<string, unknown>> {
    return this.c.request("GET", "/api/v1/auth/me");
  }

  logout(): void {
    this.c.setToken(undefined);
  }
}

class DevicesResource {
  constructor(private readonly c: VegoClient) {}

  list(query: DevicesQuery = {}): Promise<Device[]> {
    return this.c.request("GET", "/api/v1/devices", { query: query as Record<string, unknown> });
  }
  summary(): Promise<DeviceSummary> {
    return this.c.request("GET", "/api/v1/devices/summary");
  }
  create(body: DeviceCreate): Promise<Device> {
    return this.c.request("POST", "/api/v1/devices", { body });
  }
  get(id: UUID): Promise<Device> {
    return this.c.request("GET", `/api/v1/devices/${encodeURIComponent(id)}`);
  }
  twin(id: UUID): Promise<DeviceTwin> {
    return this.c.request("GET", `/api/v1/devices/${encodeURIComponent(id)}/twin`);
  }
  /** PATCH /api/v1/devices/{id}/twin/desired.
   *
   * Requires the strong ETag from the latest `devices.twin(id)` /
   * `devices.get(id)` response. This updates desired state only; callers
   * must still wait for `device_twin.reported.patch` before treating a
   * physical part as confirmed.
   */
  patchTwinDesired(
    id: UUID,
    patch: Record<string, unknown>,
    opts: { ifMatch: string },
  ): Promise<DeviceTwin> {
    return this.c.request("PATCH", `/api/v1/devices/${encodeURIComponent(id)}/twin/desired`, {
      body: { patch },
      headers: { "If-Match": opts.ifMatch },
    });
  }
  update(id: UUID, patch: Partial<Pick<Device, "label" | "target_mode" | "tags">>): Promise<Device> {
    return this.c.request("PATCH", `/api/v1/devices/${encodeURIComponent(id)}`, { body: patch });
  }
  /** Soft-delete the device (preserves event history). Admin scope only. */
  delete(id: UUID): Promise<void> {
    return this.c.request("DELETE", `/api/v1/devices/${encodeURIComponent(id)}`);
  }
  /** Recent transport sessions for the device (TCP / MQTT / BLE handshakes). */
  sessions(id: UUID): Promise<DeviceSession[]> {
    return this.c.request("GET", `/api/v1/devices/${encodeURIComponent(id)}/sessions`);
  }
}

class CommandsResource {
  constructor(private readonly c: VegoClient) {}

  private run(
    device_id: UUID,
    command: CanonicalCommand,
    opts: CommandDispatchOptions = {},
  ): Promise<CommandAck> {
    return this.dispatch(device_id, command, { transport: opts.transport });
  }

  /** POST /api/v1/commands — dispatch a canonical command. The SDK
   * synthesises an idempotency_key when the caller omits it so retries
   * are safe. */
  async dispatch(
    device_id: UUID,
    command: CanonicalCommand,
    opts: CommandDispatchOptions = {},
  ): Promise<CommandAck> {
    const body = {
      device_id,
      command: {
        idempotency_key: (command as { idempotency_key?: string }).idempotency_key ?? crypto.randomUUID(),
        ...command,
      },
      prefer_transport: opts.transport,
    };
    return this.c.request("POST", "/api/v1/commands", { body });
  }

  unlock(
    device_id: UUID,
    opts: CommandDispatchOptions & { userId?: number; resetRideTime?: boolean } = {},
  ): Promise<CommandAck> {
    const cmd: UnlockCommand = {
      name: "unlock",
      user_id: opts.userId,
      reset_ride_time: opts.resetRideTime,
    };
    return this.dispatch(device_id, cmd, { transport: opts.transport });
  }

  lock(
    device_id: UUID,
    opts: CommandDispatchOptions = {},
  ): Promise<CommandAck> {
    return this.run(device_id, { name: "lock" }, opts);
  }

  unlockExternal(
    device_id: UUID,
    target: UnlockExternalCommand["target"],
    opts: CommandDispatchOptions = {},
  ): Promise<CommandAck> {
    return this.run(device_id, { name: "unlock_external", target }, opts);
  }

  lockExternal(
    device_id: UUID,
    target: LockExternalCommand["target"],
    opts: CommandDispatchOptions = {},
  ): Promise<CommandAck> {
    return this.run(device_id, { name: "lock_external", target }, opts);
  }

  queryExternalState(
    device_id: UUID,
    target: ExternalStateTarget,
    opts: CommandDispatchOptions = {},
  ): Promise<CommandAck> {
    return this.run(device_id, { name: "query_external_state", target }, opts);
  }

  locate(device_id: UUID, opts: CommandDispatchOptions = {}): Promise<CommandAck> {
    return this.run(device_id, { name: "locate" }, opts);
  }

  wifiLocate(
    device_id: UUID,
    opts: CommandDispatchOptions & { mode?: 0 | 1 | 2 | 3; scanSeconds?: number } = {},
  ): Promise<CommandAck> {
    return this.run(device_id, { name: "wifi_locate", mode: opts.mode, scan_seconds: opts.scanSeconds }, opts);
  }

  setTracking(
    device_id: UUID,
    opts: CommandDispatchOptions & {
      trackingEnabled?: boolean;
      lockIntervalSec?: number;
      unlockIntervalSec?: number;
      backupIntervalSec?: number;
      periodPosGapMin?: number;
    } = {},
  ): Promise<CommandAck> {
    return this.run(device_id, {
      name: "set_tracking",
      tracking_enabled: opts.trackingEnabled,
      lock_interval_sec: opts.lockIntervalSec,
      unlock_interval_sec: opts.unlockIntervalSec,
      backup_interval_sec: opts.backupIntervalSec,
      period_pos_gap_min: opts.periodPosGapMin,
    }, opts);
  }

  ring(
    device_id: UUID,
    opts: CommandDispatchOptions & { times?: number } = {},
  ): Promise<CommandAck> {
    return this.run(device_id, { name: "ring", times: opts.times }, opts);
  }

  getStatus(device_id: UUID, opts: CommandDispatchOptions = {}): Promise<CommandAck> {
    return this.run(device_id, { name: "get_status" }, opts);
  }

  getFirmware(
    device_id: UUID,
    target: FirmwareTarget = "iot",
    opts: CommandDispatchOptions = {},
  ): Promise<CommandAck> {
    return this.run(device_id, { name: "get_firmware", target }, opts);
  }

  getIccid(device_id: UUID, opts: CommandDispatchOptions = {}): Promise<CommandAck> {
    return this.run(device_id, { name: "get_iccid" }, opts);
  }

  getBleMac(device_id: UUID, opts: CommandDispatchOptions = {}): Promise<CommandAck> {
    return this.run(device_id, { name: "get_ble_mac" }, opts);
  }

  setBleKey(device_id: UUID, key: string, opts: CommandDispatchOptions = {}): Promise<CommandAck> {
    return this.run(device_id, { name: "set_ble_key", key }, opts);
  }

  setBleName(device_id: UUID, bleName: string, opts: CommandDispatchOptions = {}): Promise<CommandAck> {
    return this.run(device_id, { name: "set_ble_name", ble_name: bleName }, opts);
  }

  setAudio(
    device_id: UUID,
    opts: CommandDispatchOptions & { enable?: boolean; volume?: number; mask?: string } = {},
  ): Promise<CommandAck> {
    return this.run(device_id, { name: "set_audio", enable: opts.enable, volume: opts.volume, mask: opts.mask }, opts);
  }

  setHeartbeat(
    device_id: UUID,
    intervalSec: number,
    opts: CommandDispatchOptions = {},
  ): Promise<CommandAck> {
    return this.run(device_id, { name: "set_heartbeat", interval_sec: intervalSec }, opts);
  }

  setNetwork(
    device_id: UUID,
    body: {
      serverAddr: string;
      serverPort: number;
      apnName?: string;
      apnUser?: string;
      apnPassword?: string;
      loginName?: string;
      loginPassword?: string;
    },
    opts: CommandDispatchOptions = {},
  ): Promise<CommandAck> {
    return this.run(device_id, {
      name: "set_network",
      server_addr: body.serverAddr,
      server_port: body.serverPort,
      apn_name: body.apnName,
      apn_user: body.apnUser,
      apn_password: body.apnPassword,
      login_name: body.loginName,
      login_password: body.loginPassword,
    }, opts);
  }

  setGlobal(
    device_id: UUID,
    opts: CommandDispatchOptions & {
      unlockReportEnable?: boolean;
      unlockReportGapSec?: number;
      movementAlarmEnable?: boolean;
      movementSensitivity?: 1 | 2 | 3;
      geofenceEnable?: boolean;
      geofenceUnlockOnly?: boolean;
      beaconScanEnable?: boolean;
    } = {},
  ): Promise<CommandAck> {
    return this.run(device_id, {
      name: "set_global",
      unlock_report_enable: opts.unlockReportEnable,
      unlock_report_gap_sec: opts.unlockReportGapSec,
      movement_alarm_enable: opts.movementAlarmEnable,
      movement_sensitivity: opts.movementSensitivity,
      geofence_enable: opts.geofenceEnable,
      geofence_unlock_only: opts.geofenceUnlockOnly,
      beacon_scan_enable: opts.beaconScanEnable,
    }, opts);
  }

  setEcu(
    device_id: UUID,
    opts: CommandDispatchOptions & {
      speedMode?: 1 | 2 | 3;
      lowSpeedKmh?: number;
      midSpeedKmh?: number;
      highSpeedKmh?: number;
      imperialUnits?: boolean;
      cruiseControl?: boolean;
      assistEnable?: boolean;
      climbEnable?: boolean;
      lockMotor?: boolean;
      shiftGears?: boolean;
      controlLed?: boolean;
      startupMode?: 0 | 1 | 2;
      qrcode?: string | null;
    } = {},
  ): Promise<CommandAck> {
    return this.run(device_id, {
      name: "set_ecu",
      speed_mode: opts.speedMode,
      low_speed_kmh: opts.lowSpeedKmh,
      mid_speed_kmh: opts.midSpeedKmh,
      high_speed_kmh: opts.highSpeedKmh,
      imperial_units: opts.imperialUnits,
      cruise_control: opts.cruiseControl,
      assist_enable: opts.assistEnable,
      climb_enable: opts.climbEnable,
      lock_motor: opts.lockMotor,
      shift_gears: opts.shiftGears,
      control_led: opts.controlLed,
      startup_mode: opts.startupMode,
      qrcode: opts.qrcode,
    }, opts);
  }

  setRfid(
    device_id: UUID,
    operation: "add_by_id" | "add_by_swipe" | "delete" | "delete_all" | "disable",
    opts: CommandDispatchOptions & { enableReader?: boolean; cardId?: string | null } = {},
  ): Promise<CommandAck> {
    return this.run(device_id, {
      name: "set_rfid",
      operation,
      enable_reader: opts.enableReader,
      card_id: opts.cardId,
    }, opts);
  }

  batterySwap(
    device_id: UUID,
    operation: "unlock" | "lock",
    opts: CommandDispatchOptions = {},
  ): Promise<CommandAck> {
    return this.run(device_id, { name: "battery_swap", operation }, opts);
  }

  /** Omni M131 headlight on/off control only. Do not expose this for TBIT;
   * read `commands.matrix(...)` and call `supportsCommand(...)` first. */
  setLed(
    device_id: UUID,
    headLight: LightState = "on",
    rearLight: LightState = "off",
    opts: CommandDispatchOptions = {},
  ): Promise<CommandAck> {
    return this.run(device_id, {
      name: "set_led",
      head_light: headLight,
      rear_light: rearLight,
    }, opts);
  }

  powerOff(device_id: UUID, opts: CommandDispatchOptions = {}): Promise<CommandAck> {
    return this.run(device_id, { name: "power_off" }, opts);
  }

  reboot(device_id: UUID, opts: CommandDispatchOptions = {}): Promise<CommandAck> {
    return this.run(device_id, { name: "reboot" }, opts);
  }

  transparent(
    device_id: UUID,
    body: {
      dstId: string;
      index: string;
      rwFlag?: 0 | 1;
      payloadHex?: string;
      cmd?: string | null;
      subIndex?: string | null;
    },
    opts: CommandDispatchOptions = {},
  ): Promise<CommandAck> {
    return this.run(device_id, {
      name: "transparent",
      dst_id: body.dstId,
      index: body.index,
      rw_flag: body.rwFlag,
      payload_hex: body.payloadHex,
      cmd: body.cmd,
      sub_index: body.subIndex,
    }, opts);
  }

  iotCfgReset(device_id: UUID, opts: CommandDispatchOptions = {}): Promise<CommandAck> {
    return this.run(device_id, { name: "iot_cfg_reset" }, opts);
  }

  moveVehicle(
    device_id: UUID,
    opts: CommandDispatchOptions & { enable?: boolean } = {},
  ): Promise<CommandAck> {
    return this.run(device_id, { name: "move_vehicle", enable: opts.enable }, opts);
  }

  beaconValidate(
    device_id: UUID,
    result: "valid" | "invalid_mac" | "time_error" | "rescan" | "stop" = "valid",
    opts: CommandDispatchOptions = {},
  ): Promise<CommandAck> {
    return this.run(device_id, { name: "beacon_validate", result }, opts);
  }

  queryBeacons(device_id: UUID, opts: CommandDispatchOptions = {}): Promise<CommandAck> {
    return this.run(device_id, { name: "query_beacons" }, opts);
  }

  otaStart(
    device_id: UUID,
    firmwareImageId: UUID,
    opts: CommandDispatchOptions & Omit<OtaStartCommand, "name" | "firmware_image_id"> = {},
  ): Promise<CommandAck> {
    return this.run(device_id, {
      name: "ota_start",
      firmware_image_id: firmwareImageId,
      update_type: opts.update_type,
      sub_type: opts.sub_type,
      timeout_sec: opts.timeout_sec,
      firmware_url: opts.firmware_url,
      checksum: opts.checksum,
    }, opts);
  }

  otaStop(device_id: UUID, opts: CommandDispatchOptions = {}): Promise<CommandAck> {
    return this.run(device_id, { name: "ota_stop" }, opts);
  }

  rfidAdminCard(
    device_id: UUID,
    operation: "set" | "query" | "remove",
    opts: CommandDispatchOptions & { cardId?: string | null } = {},
  ): Promise<CommandAck> {
    return this.run(device_id, { name: "rfid_admin_card", operation, card_id: opts.cardId }, opts);
  }

  voicePrompt(
    device_id: UUID,
    voiceId: string | number,
    opts: CommandDispatchOptions = {},
  ): Promise<CommandAck> {
    return this.run(device_id, { name: "voice_prompt", voice_id: voiceId }, opts);
  }

  queryParam(device_id: UUID, parameters: string[], opts: CommandDispatchOptions = {}): Promise<CommandAck> {
    return this.run(device_id, { name: "query_param", parameters }, opts);
  }

  setParam(device_id: UUID, values: Record<string, string>, opts: CommandDispatchOptions = {}): Promise<CommandAck> {
    return this.run(device_id, { name: "set_param", values }, opts);
  }

  geofenceAcc(device_id: UUID, enable: boolean, opts: CommandDispatchOptions = {}): Promise<CommandAck> {
    return this.run(device_id, { name: "geofence_acc", enable }, opts);
  }

  pauseRide(device_id: UUID, opts: CommandDispatchOptions = {}): Promise<CommandAck> {
    return this.run(device_id, { name: "pause_ride" }, opts);
  }

  resumeRide(device_id: UUID, opts: CommandDispatchOptions = {}): Promise<CommandAck> {
    return this.run(device_id, { name: "resume_ride" }, opts);
  }

  forceUnlock(device_id: UUID, reason: string, opts: CommandDispatchOptions = {}): Promise<CommandAck> {
    return this.run(device_id, { name: "force_unlock", reason }, opts);
  }

  armAntitheft(device_id: UUID, opts: CommandDispatchOptions = {}): Promise<CommandAck> {
    return this.run(device_id, { name: "arm_antitheft" }, opts);
  }

  fusionLocate(device_id: UUID, opts: CommandDispatchOptions = {}): Promise<CommandAck> {
    return this.run(device_id, { name: "fusion_locate" }, opts);
  }

  /** YHZN swap cabinet — adapter ``yhzn.swap_cabinet.http_cloud``. */
  cabinetOpenSlot(
    device_id: UUID,
    slot: number,
    opts: CommandDispatchOptions & { openType?: number } = {},
  ): Promise<CommandAck> {
    return this.run(
      device_id,
      { name: "cabinet_open_slot", slot, open_type: opts.openType ?? 1 },
      opts,
    );
  }

  cabinetQuerySlots(
    device_id: UUID,
    opts: CommandDispatchOptions & { realtime?: boolean; slot?: number } = {},
  ): Promise<CommandAck> {
    return this.run(
      device_id,
      {
        name: "cabinet_query_slots",
        realtime: opts.realtime ?? false,
        ...(opts.slot != null ? { slot: opts.slot } : {}),
      },
      opts,
    );
  }

  cabinetReboot(device_id: UUID, opts: CommandDispatchOptions = {}): Promise<CommandAck> {
    return this.run(device_id, { name: "cabinet_reboot" }, opts);
  }

  cabinetEnableSlot(device_id: UUID, slot: number, opts: CommandDispatchOptions = {}): Promise<CommandAck> {
    return this.run(device_id, { name: "cabinet_enable_slot", slot }, opts);
  }

  cabinetLockSlot(device_id: UUID, slot: number, opts: CommandDispatchOptions = {}): Promise<CommandAck> {
    return this.run(device_id, { name: "cabinet_lock_slot", slot }, opts);
  }

  cabinetChargeSlot(device_id: UUID, slot: number, opts: CommandDispatchOptions = {}): Promise<CommandAck> {
    return this.run(device_id, { name: "cabinet_charge_slot", slot }, opts);
  }

  cabinetStopCharge(device_id: UUID, slot: number, opts: CommandDispatchOptions = {}): Promise<CommandAck> {
    return this.run(device_id, { name: "cabinet_stop_charge", slot }, opts);
  }

  cabinetQueryBms(device_id: UUID, slot: number, opts: CommandDispatchOptions = {}): Promise<CommandAck> {
    return this.run(device_id, { name: "cabinet_query_bms", slot }, opts);
  }

  /** YHZN fast charger — adapter ``yhzn.fast_charger.http_cloud``. */
  chargerStart(device_id: UUID, port: number, opts: CommandDispatchOptions = {}): Promise<CommandAck> {
    return this.run(device_id, { name: "charger_start", port }, opts);
  }

  chargerStop(device_id: UUID, port: number, opts: CommandDispatchOptions = {}): Promise<CommandAck> {
    return this.run(device_id, { name: "charger_stop", port }, opts);
  }

  chargerQueryPorts(device_id: UUID, opts: CommandDispatchOptions = {}): Promise<CommandAck> {
    return this.run(device_id, { name: "charger_query_ports" }, opts);
  }

  chargerReset(device_id: UUID, opts: CommandDispatchOptions = {}): Promise<CommandAck> {
    return this.run(device_id, { name: "charger_reset" }, opts);
  }

  /** GET /api/v1/canonical/schemas — JSON-Schema definitions for every
   * command + category mapping. Used by the SPA's CommandConsole to
   * render dynamic forms. */
  schemas(): Promise<{ categories: Record<string, string[]>; commands: Record<string, { model: string; schema: unknown }> }> {
    return this.c.request("GET", "/api/v1/canonical/schemas");
  }

  /** GET /api/v1/command-matrix — product-scoped command support.
   *
   * This is the SDK-facing SSoT for whether a command should be shown or
   * attempted. Canonical schemas are vocabulary only; this matrix proves
   * product support and variant constraints.
   */
  matrix(params: {
    device_id?: UUID;
    adapter_name?: string;
    product_slug?: string;
    include_blocked?: boolean;
  } = {}): Promise<CommandMatrixResponse> {
    return this.c.request("GET", "/api/v1/command-matrix", {
      query: params as Record<string, unknown>,
    });
  }

  supportsCommand(matrix: readonly CommandMatrixEntry[] | undefined, commandName: string): boolean {
    return supportsCommand(matrix, commandName);
  }
}

class EventsResource {
  constructor(private readonly c: VegoClient) {}

  query(q: EventsQuery = {}): Promise<CanonicalEvent[]> {
    return this.c.request("GET", "/api/v1/events", { query: q as Record<string, unknown> });
  }
}

class VendorsResource {
  constructor(private readonly c: VegoClient) {}

  list(): Promise<VendorAdapter[]> {
    return this.c.request("GET", "/api/v1/vendors");
  }
  /** GET /api/v1/vendors/{name}/catalog — vendor-specific vocabulary
   * (voice IDs, parameter names, alarms…) so clients can render typed
   * pickers without hard-coding each vendor's vocabulary. */
  catalog(name: string): Promise<VendorCatalog> {
    return this.c.request("GET", `/api/v1/vendors/${encodeURIComponent(name)}/catalog`);
  }
}

class HealthResource {
  constructor(private readonly c: VegoClient) {}

  healthz(): Promise<{ status: "ok" }> {
    return this.c.request("GET", "/api/v1/healthz");
  }
  readyz(): Promise<{ status: "ready" | "degraded" }> {
    return this.c.request("GET", "/api/v1/readyz");
  }
}

class StatusResource {
  constructor(private readonly c: VegoClient) {}

  /** GET /api/v1/status — engine subsystems + adapters + protocols. */
  get(): Promise<Record<string, unknown>> {
    return this.c.request("GET", "/api/v1/status");
  }
}

class OtaResource {
  constructor(private readonly c: VegoClient) {}

  list(): Promise<FirmwareImage[]> {
    return this.c.request("GET", "/api/v1/ota/firmware");
  }

  /** Upload a firmware image. The browser builds the multipart body from
   * a `File`/`Blob`; Node callers pass a `Buffer` (which the global
   * ``Blob`` polyfill on Node 18+ converts cleanly). */
  async upload(opts: {
    vendor: string;
    hardwareType: string;
    version: string;
    file: Blob | Uint8Array;        // Node Buffer extends Uint8Array, so this covers it
    filename?: string;
    notes?: string;
  }): Promise<FirmwareImage> {
    const fd = new FormData();
    fd.set("vendor", opts.vendor);
    fd.set("hardware_type", opts.hardwareType);
    fd.set("version", opts.version);
    if (opts.notes) fd.set("notes", opts.notes);
    const blob = opts.file instanceof Blob
      ? opts.file
      : new Blob([opts.file as BlobPart], { type: "application/octet-stream" });
    fd.set("file", blob, opts.filename ?? `${opts.vendor}-${opts.version}.bin`);
    return this.c.request("POST", "/api/v1/ota/firmware", {
      body: fd,
      // Let fetch set the multipart boundary itself; force-skip JSON shape.
      bodyRaw: true,
    });
  }

  jobs(): Promise<OtaJob[]> {
    return this.c.request("GET", "/api/v1/ota/jobs");
  }
}

class SimulatorsResource {
  constructor(private readonly c: VegoClient) {}

  list(): Promise<SimRun[]> {
    return this.c.request("GET", "/api/v1/simulators");
  }
  spawn(req: SimSpawnRequest): Promise<SimRun> {
    return this.c.request("POST", "/api/v1/simulators/spawn", { body: req });
  }
  stop(id: string): Promise<SimRun> {
    return this.c.request("DELETE", `/api/v1/simulators/${encodeURIComponent(id)}`);
  }
}

class AdminResource {
  constructor(private readonly c: VegoClient) {}

  readonly apiKeys = {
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
    }): Promise<ApiKeyCreated> =>
      this.c.request("POST", "/api/v1/admin/api-keys", { body }),

    list: (): Promise<ApiKeySummary[]> =>
      this.c.request("GET", "/api/v1/admin/api-keys"),

    /** Revoke a key. Cache is invalidated immediately — the next request
     * with the revoked key returns 401 within milliseconds. */
    revoke: (id: UUID): Promise<ApiKeySummary> =>
      this.c.request("DELETE", `/api/v1/admin/api-keys/${encodeURIComponent(id)}`),

    /** GET /api/v1/admin/api-keys/scopes — flat catalogue of grantable
     * scope strings (`events:read`, `commands:write`, `webhooks:admin`, `*`, ...). */
    scopes: (): Promise<string[]> =>
      this.c.request("GET", "/api/v1/admin/api-keys/scopes"),

    /** GET /api/v1/admin/api-keys/roles — curated role presets the SPA
     * uses for its "New API Key" picker. Use these to render the same
     * picker in your own admin UI. */
    roles: (): Promise<ApiKeyRolePreset[]> =>
      this.c.request("GET", "/api/v1/admin/api-keys/roles"),

    /** GET /api/v1/admin/api-keys/permissions — scopes grouped by
     * resource (devices / events / commands / OTA / admin). Drives the
     * grouped fine-tuning view in the SPA. */
    permissions: (): Promise<PermissionGroup[]> =>
      this.c.request("GET", "/api/v1/admin/api-keys/permissions"),
  };

  readonly webhooks = {
    create: (body: {
      name: string;
      url: string;
      event_filter: string[];
      secret?: string;
      active?: boolean;
    }): Promise<Webhook> =>
      this.c.request("POST", "/api/v1/admin/webhooks", { body }),

    list: (): Promise<Webhook[]> =>
      this.c.request("GET", "/api/v1/admin/webhooks"),

    update: (id: UUID, patch: Partial<Pick<Webhook, "name" | "url" | "event_filter" | "secret" | "active">>): Promise<Webhook> =>
      this.c.request("PATCH", `/api/v1/admin/webhooks/${encodeURIComponent(id)}`, { body: patch }),

    delete: (id: UUID): Promise<void> =>
      this.c.request("DELETE", `/api/v1/admin/webhooks/${encodeURIComponent(id)}`),

    /** Recent webhook delivery attempts. Pass ``since`` to scope a
     * window; pass ``min_attempt=2`` to surface retries only. */
    deliveries: (query: {
      since?: string;
      webhook_id?: UUID;
      min_attempt?: number;
      limit?: number;
    } = {}): Promise<WebhookDelivery[]> =>
      this.c.request("GET", "/api/v1/admin/webhooks/deliveries", { query }),
  };

  readonly services = {
    /** Force the MQTT bridge to drop + reconnect (use after a broker
     * password rotation). */
    mqttReconnect: (): Promise<{ ok: true }> =>
      this.c.request("POST", "/api/v1/admin/services/mqtt/reconnect"),

    /** Re-discover vendor adapters via entry points + local-register
     * fallback. Picks up newly-installed plug-ins without restarting
     * the container. */
    pluginsReload: (): Promise<{ ok: true; adapters: string[] }> =>
      this.c.request("POST", "/api/v1/admin/services/plugins/reload"),

    /** Drop all in-memory caches (API-key cache, schema cache, …). */
    cacheClear: (): Promise<{ ok: true }> =>
      this.c.request("POST", "/api/v1/admin/services/cache/clear"),

    /** Flush queued webhook deliveries immediately. */
    webhooksFlush: (): Promise<{ ok: true; flushed: number }> =>
      this.c.request("POST", "/api/v1/admin/services/webhooks/flush"),
  };
}

// ---- helpers -------------------------------------------------------------

function isObject(x: unknown): x is Record<string, unknown> {
  return !!x && typeof x === "object" && !Array.isArray(x);
}

function errorDetail(body: unknown, fallback: string): string {
  if (!isObject(body)) return fallback;
  const detail = body.detail;
  if (typeof detail === "string") return detail;
  if (isObject(detail)) {
    const message = detail.message;
    const error = detail.error;
    if (typeof message === "string") return message;
    if (typeof error === "string") return error;
  }
  const message = body.message;
  const error = body.error;
  if (typeof message === "string") return message;
  if (typeof error === "string") return error;
  return fallback;
}

export function supportsCommand(
  matrix: readonly CommandMatrixEntry[] | undefined,
  commandName: string,
): boolean {
  return (matrix ?? []).some(
    (row) => row.name === commandName && (row.support === "supported" || row.support === "partial"),
  );
}
