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
///   Commands.setLed(headLight: 'on')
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

  const VendorAdapter({
    required this.name,
    required this.vendor,
    required this.description,
    required this.package,
    required this.version,
    required this.capabilities,
    required this.transports,
    required this.deviceKinds,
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
