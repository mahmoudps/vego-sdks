/// Canonical models — typed Dart equivalents of the engine's Pydantic
/// schemas. Keep this small surface (we don't try to mirror every
/// nullable field); the SDK returns raw `Map<String, dynamic>` where
/// the schema is fuzzy, so callers can pluck additional fields ad hoc.

import 'package:meta/meta.dart';

/// A registered device. Mirrors `engine/.../persistence/models.py::Device`
/// + the Phase B "last_*" snapshot columns.
@immutable
class Device {
  final String id;
  final String imei;
  final String? label;
  final String vendor;
  final String adapterName;
  final String deviceKind;
  final String? hardwareType;
  final String targetMode;
  final DateTime? lastSeenAt;
  // Online/status projection — computed by the engine on every response
  // (engine `DeviceOut`/`device_status`). Optional so older backends stay
  // compatible.
  final bool? online;
  final String? status;
  final String? statusReason;
  final DateTime? statusCheckedAt;
  final int? statusAgeSeconds;
  final int? onlineWindowSeconds;
  final Map<String, String> fwVersions;
  final Map<String, dynamic> tags;
  final Map<String, dynamic> deviceTwin;
  final double? lastBatterySoc;
  final double? lastBatteryVoltageV;
  final double? lastLat;
  final double? lastLng;
  final bool? lastCharging;
  final int? lastCsq;
  final DateTime? lastEventTime;

  const Device({
    required this.id,
    required this.imei,
    required this.vendor,
    required this.adapterName,
    required this.deviceKind,
    required this.targetMode,
    this.label,
    this.hardwareType,
    this.lastSeenAt,
    this.online,
    this.status,
    this.statusReason,
    this.statusCheckedAt,
    this.statusAgeSeconds,
    this.onlineWindowSeconds,
    this.fwVersions = const {},
    this.tags = const {},
    this.deviceTwin = const {},
    this.lastBatterySoc,
    this.lastBatteryVoltageV,
    this.lastLat,
    this.lastLng,
    this.lastCharging,
    this.lastCsq,
    this.lastEventTime,
  });

  factory Device.fromJson(Map<String, dynamic> j) => Device(
        id: j['id'] as String,
        imei: j['imei'] as String,
        label: j['label'] as String?,
        vendor: j['vendor'] as String? ?? 'unknown',
        adapterName: j['adapter_name'] as String? ?? '',
        deviceKind: j['device_kind'] as String? ?? 'unknown',
        hardwareType: j['hardware_type'] as String?,
        targetMode: j['target_mode'] as String? ?? 'live',
        lastSeenAt: _date(j['last_seen_at']),
        online: j['online'] as bool?,
        status: j['status'] as String?,
        statusReason: j['status_reason'] as String?,
        statusCheckedAt: _date(j['status_checked_at']),
        statusAgeSeconds: _num(j['status_age_seconds'])?.toInt(),
        onlineWindowSeconds: _num(j['online_window_seconds'])?.toInt(),
        fwVersions: Map<String, String>.from(
            (j['fw_versions'] as Map?)?.cast<String, String>() ?? const {}),
        tags: Map<String, dynamic>.from((j['tags'] as Map?) ?? const {}),
        deviceTwin:
            Map<String, dynamic>.from((j['device_twin'] as Map?) ?? const {}),
        lastBatterySoc: _num(j['last_battery_soc'])?.toDouble(),
        lastBatteryVoltageV: _num(j['last_battery_voltage_v'])?.toDouble(),
        lastLat: _num(j['last_lat'])?.toDouble(),
        lastLng: _num(j['last_lng'])?.toDouble(),
        lastCharging: j['last_charging'] as bool?,
        lastCsq: _num(j['last_csq'])?.toInt(),
        lastEventTime: _date(j['last_event_time']),
      );
}

/// Generic event envelope. The engine emits ~16 distinct ``kind`` values
/// today (location, heartbeat, alarm, command_ack, etc.); the SDK keeps
/// them all in a single class so callers can ``switch (ev.kind) {…}``
/// without an exhaustive subclass tree (Dart sealed classes would force
/// us to refactor on every schema bump). Use [payload] / [rawJson] to
/// reach the kind-specific fields.
@immutable
class VegoEvent {
  final String kind;
  final String deviceId;
  final DateTime? time;
  final DateTime? receivedAt;

  /// Top-level fields the engine pulls out (lat/lng for location,
  /// voltage_pct for heartbeat, etc.). Same shape as the wire JSON.
  final Map<String, dynamic> rawJson;

  const VegoEvent({
    required this.kind,
    required this.deviceId,
    required this.rawJson,
    this.time,
    this.receivedAt,
  });

  factory VegoEvent.fromJson(Map<String, dynamic> j) => VegoEvent(
        kind: j['kind'] as String? ?? 'unknown',
        deviceId: j['device_id'] as String? ?? '',
        rawJson: j,
        time: _date(j['time']),
        receivedAt: _date(j['received_at']),
      );

  /// Convenience accessor for fields nested under "payload" on some kinds
  /// (e.g. heartbeat payload.voltage_pct in legacy events).
  Map<String, dynamic> get payload =>
      (rawJson['payload'] as Map?)?.cast<String, dynamic>() ?? const {};

  /// Present on `kind == "device_twin.reported.patch"`. This is the same
  /// Device Twin projection returned by REST `devices.twin(id)`.
  Map<String, dynamic> get deviceTwin =>
      (rawJson['device_twin'] as Map?)?.cast<String, dynamic>() ?? const {};

  T? field<T>(String key) => rawJson[key] as T?;

  // Common typed accessors so callers don't have to cast.
  double? get lat => _num(rawJson['lat'])?.toDouble();
  double? get lng => _num(rawJson['lng'])?.toDouble();
  double? get speedKmh => _num(rawJson['speed_kmh'])?.toDouble();
  int? get voltagePct => _num(rawJson['voltage_pct'])?.toInt();
  String? get alarmType => rawJson['alarm_type'] as String?;
}

/// A canonical command — the SDK accepts these as ``Map<String,dynamic>``
/// shapes built via factory constructors so callers don't memorise key
/// names:
///
///   Commands.unlock(userId: 42)
///   Commands.voicePrompt('welcome')
///   Commands.setLed(headLight: 'on') // Omni M131 only; check matrix first.
class Commands {
  Commands._();

  static Map<String, dynamic> unlock(
          {int userId = 0, bool resetRideTime = true}) =>
      {'name': 'unlock', 'user_id': userId, 'reset_ride_time': resetRideTime};

  static Map<String, dynamic> lock() => {'name': 'lock'};
  static Map<String, dynamic> locate() => {'name': 'locate'};
  static Map<String, dynamic> ring({int times = 8}) =>
      {'name': 'ring', 'times': times};
  static Map<String, dynamic> reboot() => {'name': 'reboot'};
  static Map<String, dynamic> powerOff() => {'name': 'power_off'};
  static Map<String, dynamic> pauseRide() => {'name': 'pause_ride'};
  static Map<String, dynamic> resumeRide() => {'name': 'resume_ride'};
  static Map<String, dynamic> forceUnlock({required String reason}) =>
      {'name': 'force_unlock', 'reason': reason};
  static Map<String, dynamic> armAntitheft() => {'name': 'arm_antitheft'};
  static Map<String, dynamic> fusionLocate() => {'name': 'fusion_locate'};

  static Map<String, dynamic> voicePrompt(Object voiceId) =>
      {'name': 'voice_prompt', 'voice_id': voiceId};
  static Map<String, dynamic> setLed({
    String headLight = 'on',
    String rearLight = 'off',
  }) =>
      {'name': 'set_led', 'head_light': headLight, 'rear_light': rearLight};
  static Map<String, dynamic> queryParam(List<String> parameters) =>
      {'name': 'query_param', 'parameters': parameters};
  static Map<String, dynamic> setParam(Map<String, String> values) =>
      {'name': 'set_param', 'values': values};
  static Map<String, dynamic> geofenceAcc({required bool enable}) =>
      {'name': 'geofence_acc', 'enable': enable};
  static Map<String, dynamic> batterySwap({required String operation}) =>
      {'name': 'battery_swap', 'operation': operation};

  static Map<String, dynamic> unlockExternal({required String target}) =>
      {'name': 'unlock_external', 'target': target};
  static Map<String, dynamic> lockExternal({required String target}) =>
      {'name': 'lock_external', 'target': target};
  static Map<String, dynamic> queryExternalState({required String target}) =>
      {'name': 'query_external_state', 'target': target};

  static Map<String, dynamic> setTracking({
    bool trackingEnabled = true,
    int lockIntervalSec = 0,
    int unlockIntervalSec = 60,
    int backupIntervalSec = 240,
    int periodPosGapMin = 60,
  }) =>
      {
        'name': 'set_tracking',
        'tracking_enabled': trackingEnabled,
        'lock_interval_sec': lockIntervalSec,
        'unlock_interval_sec': unlockIntervalSec,
        'backup_interval_sec': backupIntervalSec,
        'period_pos_gap_min': periodPosGapMin,
      };

  static Map<String, dynamic> wifiLocate({int mode = 0, int scanSeconds = 3}) =>
      {'name': 'wifi_locate', 'mode': mode, 'scan_seconds': scanSeconds};
  static Map<String, dynamic> getStatus() => {'name': 'get_status'};
  static Map<String, dynamic> getFirmware({String target = 'iot'}) =>
      {'name': 'get_firmware', 'target': target};
  static Map<String, dynamic> getIccid() => {'name': 'get_iccid'};
  static Map<String, dynamic> getBleMac() => {'name': 'get_ble_mac'};
  static Map<String, dynamic> setBleKey(String key) =>
      {'name': 'set_ble_key', 'key': key};
  static Map<String, dynamic> setBleName(String bleName) =>
      {'name': 'set_ble_name', 'ble_name': bleName};
  static Map<String, dynamic> setAudio({
    bool enable = true,
    int volume = 10,
    String mask = '1111111111111',
  }) =>
      {'name': 'set_audio', 'enable': enable, 'volume': volume, 'mask': mask};
  static Map<String, dynamic> setHeartbeat({int intervalSec = 240}) =>
      {'name': 'set_heartbeat', 'interval_sec': intervalSec};
  static Map<String, dynamic> setNetwork({
    required String serverAddr,
    required int serverPort,
    String apnName = '',
    String apnUser = '',
    String apnPassword = '',
    String loginName = '',
    String loginPassword = '',
  }) =>
      {
        'name': 'set_network',
        'server_addr': serverAddr,
        'server_port': serverPort,
        'apn_name': apnName,
        'apn_user': apnUser,
        'apn_password': apnPassword,
        'login_name': loginName,
        'login_password': loginPassword,
      };
  static Map<String, dynamic> setGlobal({
    bool unlockReportEnable = false,
    int unlockReportGapSec = 10,
    bool movementAlarmEnable = true,
    int movementSensitivity = 2,
    bool geofenceEnable = true,
    bool geofenceUnlockOnly = true,
    bool beaconScanEnable = false,
  }) =>
      {
        'name': 'set_global',
        'unlock_report_enable': unlockReportEnable,
        'unlock_report_gap_sec': unlockReportGapSec,
        'movement_alarm_enable': movementAlarmEnable,
        'movement_sensitivity': movementSensitivity,
        'geofence_enable': geofenceEnable,
        'geofence_unlock_only': geofenceUnlockOnly,
        'beacon_scan_enable': beaconScanEnable,
      };
  static Map<String, dynamic> setEcu({
    int speedMode = 1,
    int lowSpeedKmh = 10,
    int midSpeedKmh = 15,
    int highSpeedKmh = 20,
    bool imperialUnits = false,
    bool cruiseControl = false,
    bool assistEnable = true,
    bool climbEnable = false,
    bool lockMotor = false,
    bool shiftGears = false,
    bool controlLed = false,
    int startupMode = 0,
    String? qrcode,
  }) =>
      {
        'name': 'set_ecu',
        'speed_mode': speedMode,
        'low_speed_kmh': lowSpeedKmh,
        'mid_speed_kmh': midSpeedKmh,
        'high_speed_kmh': highSpeedKmh,
        'imperial_units': imperialUnits,
        'cruise_control': cruiseControl,
        'assist_enable': assistEnable,
        'climb_enable': climbEnable,
        'lock_motor': lockMotor,
        'shift_gears': shiftGears,
        'control_led': controlLed,
        'startup_mode': startupMode,
        if (qrcode != null) 'qrcode': qrcode,
      };
  static Map<String, dynamic> setRfid({
    required String operation,
    bool enableReader = true,
    String? cardId,
  }) =>
      {
        'name': 'set_rfid',
        'operation': operation,
        'enable_reader': enableReader,
        if (cardId != null) 'card_id': cardId,
      };
  static Map<String, dynamic> transparent({
    required String dstId,
    required String index,
    int rwFlag = 0,
    String payloadHex = '',
    String? cmd,
    String? subIndex,
  }) =>
      {
        'name': 'transparent',
        'dst_id': dstId,
        'index': index,
        'rw_flag': rwFlag,
        'payload_hex': payloadHex,
        if (cmd != null) 'cmd': cmd,
        if (subIndex != null) 'sub_index': subIndex,
      };
  static Map<String, dynamic> iotCfgReset() => {'name': 'iot_cfg_reset'};
  static Map<String, dynamic> moveVehicle({bool enable = true}) =>
      {'name': 'move_vehicle', 'enable': enable};
  static Map<String, dynamic> beaconValidate({String result = 'valid'}) =>
      {'name': 'beacon_validate', 'result': result};
  static Map<String, dynamic> queryBeacons() => {'name': 'query_beacons'};
  static Map<String, dynamic> otaStart({
    required String firmwareImageId,
    String updateType = 'iot',
    int subType = 0,
    int timeoutSec = 300,
    String? firmwareUrl,
    String? checksum,
  }) =>
      {
        'name': 'ota_start',
        'firmware_image_id': firmwareImageId,
        'update_type': updateType,
        'sub_type': subType,
        'timeout_sec': timeoutSec,
        if (firmwareUrl != null) 'firmware_url': firmwareUrl,
        if (checksum != null) 'checksum': checksum,
      };
  static Map<String, dynamic> otaStop() => {'name': 'ota_stop'};
  static Map<String, dynamic> rfidAdminCard({
    required String operation,
    String? cardId,
  }) =>
      {
        'name': 'rfid_admin_card',
        'operation': operation,
        if (cardId != null) 'card_id': cardId,
      };

  static bool supportsCommand(
          List<CommandMatrixEntry>? matrix, String commandName) =>
      (matrix ?? const []).any((row) =>
          row.name == commandName &&
          (row.support == 'supported' || row.support == 'partial'));
}

@immutable
class CommandAck {
  final String status;
  final int? code;
  final String? detail;
  final String? correlationId;
  final int? operationId;
  final double? latencyMs;

  const CommandAck({
    required this.status,
    this.code,
    this.detail,
    this.correlationId,
    this.operationId,
    this.latencyMs,
  });

  bool get isSuccess => (code ?? 0) >= 200 && (code ?? 0) < 300;

  factory CommandAck.fromJson(Map<String, dynamic> j) => CommandAck(
        status: j['status'] as String? ?? 'unknown',
        code: _num(j['code'])?.toInt(),
        detail: j['detail'] as String?,
        correlationId: j['correlation_id'] as String?,
        operationId: _num(j['operation_id'])?.toInt(),
        latencyMs: _num(j['latency_ms'])?.toDouble(),
      );
}

@immutable
class VendorAdapter {
  final String name;
  final String vendor;
  final String description;
  final String package;
  final String version;
  final List<String> capabilities;
  final List<String> transports;
  final List<String> deviceKinds;
  final List<CommandMatrixEntry> commandMatrix;

  const VendorAdapter({
    required this.name,
    required this.vendor,
    required this.description,
    required this.package,
    required this.version,
    required this.capabilities,
    required this.transports,
    required this.deviceKinds,
    this.commandMatrix = const [],
  });

  factory VendorAdapter.fromJson(Map<String, dynamic> j) => VendorAdapter(
        name: j['name'] as String,
        vendor: j['vendor'] as String? ?? 'unknown',
        description: j['description'] as String? ?? '',
        package: j['package'] as String? ?? '',
        version: j['version'] as String? ?? '',
        capabilities:
            List<String>.from((j['capabilities'] as List?) ?? const []),
        transports: List<String>.from((j['transports'] as List?) ?? const []),
        deviceKinds:
            List<String>.from((j['device_kinds'] as List?) ?? const []),
        commandMatrix: ((j['command_matrix'] as List?) ?? const [])
            .map((row) =>
                CommandMatrixEntry.fromJson(Map<String, dynamic>.from(row as Map)))
            .toList(),
      );
}

@immutable
class CommandMatrixEntry {
  final String name;
  final String capability;
  final String support;
  final List<String> transports;
  final String ackPolicy;
  final Map<String, dynamic> payloadConstraints;
  final bool dangerous;
  final String? sourceRef;
  final String? notes;
  final String? company;
  final String productSlug;
  final String? deviceKind;
  final String? adapterName;

  const CommandMatrixEntry({
    required this.name,
    required this.capability,
    required this.support,
    required this.transports,
    required this.ackPolicy,
    required this.payloadConstraints,
    required this.dangerous,
    required this.productSlug,
    this.company,
    this.deviceKind,
    this.sourceRef,
    this.notes,
    this.adapterName,
  });

  factory CommandMatrixEntry.fromJson(Map<String, dynamic> j) => CommandMatrixEntry(
        name: j['name'] as String? ?? '',
        capability: j['capability'] as String? ?? '',
        support: j['support'] as String? ?? 'deferred',
        transports: List<String>.from((j['transports'] as List?) ?? const []),
        ackPolicy: j['ack_policy'] as String? ?? 'adapter_default',
        payloadConstraints: Map<String, dynamic>.from(
          (j['payload_constraints'] as Map?) ?? const {},
        ),
        dangerous: j['dangerous'] as bool? ?? false,
        sourceRef: j['source_ref'] as String?,
        notes: j['notes'] as String?,
        company: j['company'] as String?,
        productSlug: j['product_slug'] as String? ?? '',
        deviceKind: j['device_kind'] as String?,
        adapterName: j['adapter_name'] as String?,
      );
}

@immutable
class VendorCatalog {
  final List<Map<String, dynamic>> voices;
  final List<Map<String, dynamic>> parameters;
  final List<Map<String, dynamic>> remoteControl;
  final List<Map<String, dynamic>> alarms;
  final List<Map<String, dynamic>> autoEvents;

  const VendorCatalog({
    this.voices = const [],
    this.parameters = const [],
    this.remoteControl = const [],
    this.alarms = const [],
    this.autoEvents = const [],
  });

  factory VendorCatalog.fromJson(Map<String, dynamic> j) => VendorCatalog(
        voices: List<Map<String, dynamic>>.from(
            (j['voices'] as List?)?.cast<Map<String, dynamic>>() ?? const []),
        parameters: List<Map<String, dynamic>>.from(
            (j['parameters'] as List?)?.cast<Map<String, dynamic>>() ??
                const []),
        remoteControl: List<Map<String, dynamic>>.from(
            (j['remote_control'] as List?)?.cast<Map<String, dynamic>>() ??
                const []),
        alarms: List<Map<String, dynamic>>.from(
            (j['alarms'] as List?)?.cast<Map<String, dynamic>>() ?? const []),
        autoEvents: List<Map<String, dynamic>>.from(
            (j['auto_events'] as List?)?.cast<Map<String, dynamic>>() ??
                const []),
      );
}

@immutable
class AuthSession {
  final String accessToken;
  final String role;
  final String email;

  const AuthSession(
      {required this.accessToken, required this.role, required this.email});

  factory AuthSession.fromJson(Map<String, dynamic> j) => AuthSession(
        accessToken: j['access_token'] as String,
        role: j['role'] as String? ?? 'user',
        email: j['email'] as String? ?? '',
      );
}

// ---- helpers --------------------------------------------------------------

DateTime? _date(Object? v) {
  if (v == null) return null;
  return DateTime.tryParse(v as String);
}

num? _num(Object? v) {
  if (v == null) return null;
  if (v is num) return v;
  if (v is String) return num.tryParse(v);
  return null;
}
