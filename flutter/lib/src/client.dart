/// REST client + entry point for the Vego IoT SDK.
///
/// One [VegoClient] instance per app; resource calls are sync-looking
/// `Future<T>`s so `await client.devices.list()` is the natural code
/// shape. WebSocket streams are exposed via [VegoClient.stream] which
/// returns a `Stream<VegoEvent>` backed by an auto-reconnecting
/// `WebSocketChannel`.

import 'dart:async';
import 'dart:convert';
import 'dart:math' as math;

import 'package:http/http.dart' as http;

import '../resources/audit.dart' as audit_resource;
import '../resources/geofences.dart' as geofences_resource;
import '../resources/maintenance.dart' as maintenance_resource;
import '../resources/me.dart' as me_resource;
import '../resources/notifications.dart' as notifications_resource;
import '../resources/operators.dart' as operators_resource;
import '../resources/ota_campaigns.dart' as ota_campaigns_resource;
import '../resources/products.dart' as products_resource;
import '../resources/reports.dart' as reports_resource;
import '../resources/tenants.dart' as tenants_resource;
import 'models.dart';
import 'ws.dart';

/// Raised when the engine returns a non-2xx response.
class VegoException implements Exception {
  final int status;
  final String detail;
  final Object? body;

  VegoException(this.status, this.detail, [this.body]);

  @override
  String toString() => 'VegoException($status): $detail';
}

class VegoClient {
  /// Engine base URL (no trailing slash). Required.
  final String baseUrl;

  /// Per-request timeout. Defaults to 15 s.
  final Duration timeout;

  String? _token;
  final http.Client _http;

  /// Construct a client. Pass exactly one of [token] (short-lived JWT
  /// from `auth.login`) or [apiKey] (long-lived `vego_iot_…` token from
  /// Settings → API keys). Both ride the same `Authorization: Bearer`
  /// header — the engine discriminates by prefix.
  VegoClient({
    required this.baseUrl,
    String? token,
    String? apiKey,
    this.timeout = const Duration(seconds: 15),
    http.Client? httpClient,
  })  : assert(token == null || apiKey == null,
            'Pass either token (JWT) or apiKey, not both'),
        _token = token ?? apiKey,
        _http = httpClient ?? http.Client();

  String? get token => _token;
  set token(String? t) => _token = t;

  void close() => _http.close();

  // ---- resources --------------------------------------------------------
  late final AuthResource auth = AuthResource(this);
  late final DevicesResource devices = DevicesResource(this);
  late final CommandsResource commands = CommandsResource(this);
  late final EventsResource events = EventsResource(this);
  late final VendorsResource vendors = VendorsResource(this);
  late final HealthResource health = HealthResource(this);
  late final OtaResource ota = OtaResource(this);
  late final ota_campaigns_resource.OtaCampaignsResource otaCampaigns =
      ota_campaigns_resource.OtaCampaignsResource(this);
  late final SimulatorsResource simulators = SimulatorsResource(this);
  late final StatusResource status = StatusResource(this);
  late final AdminResource admin = AdminResource(this);
  late final audit_resource.AuditResource audit =
      audit_resource.AuditResource(this);
  late final geofences_resource.GeofencesResource geofences =
      geofences_resource.GeofencesResource(this);
  late final maintenance_resource.MaintenanceResource maintenance =
      maintenance_resource.MaintenanceResource(this);
  late final me_resource.MeResource me = me_resource.MeResource(this);
  late final notifications_resource.NotificationsResource notifications =
      notifications_resource.NotificationsResource(this);
  late final operators_resource.OperatorsResource operators =
      operators_resource.OperatorsResource(this);
  late final products_resource.ProductsResource products =
      products_resource.ProductsResource(this);
  late final reports_resource.ReportsResource reports =
      reports_resource.ReportsResource(this);
  late final tenants_resource.TenantsResource tenants =
      tenants_resource.TenantsResource(this);

  /// Live event stream — auto-reconnecting WebSocket. Pass an optional
  /// [VegoStreamFilter] to receive only matching events.
  Stream<VegoEvent> stream([VegoStreamFilter? filter]) {
    if (_token == null) {
      throw StateError(
          'VegoClient.stream: not authenticated (call auth.login first)');
    }
    return openVegoStream(
        baseUrl: baseUrl,
        token: _token!,
        filter: filter ?? const VegoStreamFilter());
  }

  /// Stream Device Twin reported-state patches for one device or the full fleet.
  /// Frames have `kind == "device_twin.reported.patch"` and expose [VegoEvent.deviceTwin].
  Stream<VegoEvent> twinStream({String? deviceId}) {
    return stream(VegoStreamFilter(
      kinds: const ['device_twin.reported.patch'],
      deviceId: deviceId,
    ));
  }

  // ---- low-level request helper -----------------------------------------
  Future<dynamic> request(
    String method,
    String path, {
    Map<String, dynamic>? query,
    Object? body,
    Map<String, String>? headers,
  }) async {
    final uri =
        Uri.parse('${baseUrl.replaceFirst(RegExp(r'/+$'), '')}$path').replace(
      queryParameters: query?.map((k, v) => MapEntry(k, v?.toString() ?? '')),
    );
    final hdrs = <String, String>{'Accept': 'application/json', ...?headers};
    if (_token != null) hdrs['Authorization'] = 'Bearer $_token';
    if (body != null) hdrs['Content-Type'] = 'application/json';

    final req = http.Request(method, uri);
    req.headers.addAll(hdrs);
    if (body != null) req.body = jsonEncode(body);

    final streamed = await _http.send(req).timeout(timeout);
    final res = await http.Response.fromStream(streamed);

    if (res.statusCode == 204) return null;

    final isJson = (res.headers['content-type'] ?? '').contains('json');
    final parsed =
        isJson && res.body.isNotEmpty ? jsonDecode(res.body) : res.body;

    if (res.statusCode < 200 || res.statusCode >= 300) {
      final detail = _errorDetail(parsed, res.reasonPhrase ?? 'http error');
      throw VegoException(res.statusCode, detail, parsed);
    }
    return parsed;
  }

  /// Generate a UUIDv4 for an idempotency key — pure Dart, no extra dep.
  static String uuid() {
    final rng = math.Random.secure();
    final bytes = List<int>.generate(16, (_) => rng.nextInt(256));
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    String h(int i, int n) => bytes
        .sublist(i, i + n)
        .map((b) => b.toRadixString(16).padLeft(2, '0'))
        .join();
    return '${h(0, 4)}-${h(4, 2)}-${h(6, 2)}-${h(8, 2)}-${h(10, 6)}';
  }
}

// ---- resource modules ----------------------------------------------------

class AuthResource {
  final VegoClient _c;
  AuthResource(this._c);

  /// POST /api/v1/auth/login — caches the JWT on the client.
  Future<AuthSession> login(String email, String password,
      {bool persist = true}) async {
    final raw = await _c.request('POST', '/api/v1/auth/login',
        body: {'email': email, 'password': password});
    final s = AuthSession.fromJson(Map<String, dynamic>.from(raw as Map));
    if (persist) _c.token = s.accessToken;
    return s;
  }

  Future<Map<String, dynamic>> me() async {
    final raw = await _c.request('GET', '/api/v1/auth/me');
    return Map<String, dynamic>.from(raw as Map);
  }

  void logout() => _c.token = null;
}

class DevicesResource {
  final VegoClient _c;
  DevicesResource(this._c);

  Future<List<Device>> list({
    String? q,
    String? status,
    String? vendor,
    String? deviceKind,
    String? imei,
    String? targetMode,
    String? lifecycle,
    String? tag,
    String? sort,
    String? cursor,
    int? offset,
    int? limit,
  }) async {
    final raw = await _c.request('GET', '/api/v1/devices', query: {
      if (q != null) 'q': q,
      if (status != null) 'status': status,
      if (vendor != null) 'vendor': vendor,
      if (deviceKind != null) 'device_kind': deviceKind,
      if (imei != null) 'imei': imei,
      if (targetMode != null) 'target_mode': targetMode,
      if (lifecycle != null) 'lifecycle': lifecycle,
      if (tag != null) 'tag': tag,
      if (sort != null) 'sort': sort,
      if (cursor != null) 'cursor': cursor,
      if (offset != null) 'offset': offset,
      if (limit != null) 'limit': limit,
    });
    return (raw as List)
        .map((j) => Device.fromJson(Map<String, dynamic>.from(j as Map)))
        .toList();
  }

  Future<Map<String, dynamic>> summary() async {
    final raw = await _c.request('GET', '/api/v1/devices/summary');
    return Map<String, dynamic>.from(raw as Map);
  }

  Future<Device> create(Map<String, dynamic> body) async {
    final raw = await _c.request('POST', '/api/v1/devices', body: body);
    return Device.fromJson(Map<String, dynamic>.from(raw as Map));
  }

  Future<Device> get(String id) async {
    final raw =
        await _c.request('GET', '/api/v1/devices/${Uri.encodeComponent(id)}');
    return Device.fromJson(Map<String, dynamic>.from(raw as Map));
  }

  Future<Map<String, dynamic>> twin(String id) async {
    final raw = await _c.request(
        'GET', '/api/v1/devices/${Uri.encodeComponent(id)}/twin');
    return Map<String, dynamic>.from(raw as Map);
  }

  /// Patch desired Device Twin state with the ETag from the latest
  /// Device/Twin GET. Treat hardware as confirmed only after a
  /// device_twin.reported.patch event arrives.
  Future<Map<String, dynamic>> patchTwinDesired(
    String id,
    Map<String, dynamic> patch, {
    required String ifMatch,
  }) async {
    final raw = await _c.request(
      'PATCH',
      '/api/v1/devices/${Uri.encodeComponent(id)}/twin/desired',
      body: {'patch': patch},
      headers: {'If-Match': ifMatch},
    );
    return Map<String, dynamic>.from(raw as Map);
  }

  Future<Device> update(String id, Map<String, dynamic> patch) async {
    final raw = await _c.request(
        'PATCH', '/api/v1/devices/${Uri.encodeComponent(id)}',
        body: patch);
    return Device.fromJson(Map<String, dynamic>.from(raw as Map));
  }

  /// Soft-delete the device (preserves event history). Admin-only.
  Future<void> delete(String id) async {
    await _c.request('DELETE', '/api/v1/devices/${Uri.encodeComponent(id)}');
  }

  /// Recent transport sessions for the device (TCP / MQTT / BLE handshakes).
  Future<List<Map<String, dynamic>>> sessions(String id) async {
    final raw = await _c.request(
        'GET', '/api/v1/devices/${Uri.encodeComponent(id)}/sessions');
    return (raw as List)
        .map((j) => Map<String, dynamic>.from(j as Map))
        .toList();
  }
}

class CommandsResource {
  final VegoClient _c;
  CommandsResource(this._c);

  /// Dispatch a canonical command. Auto-fills [idempotencyKey] if absent.
  Future<CommandAck> dispatch(
    String deviceId,
    Map<String, dynamic> command, {
    String? transport,
  }) async {
    command = {
      'idempotency_key': command['idempotency_key'] ?? VegoClient.uuid(),
      ...command,
    };
    final body = {
      'device_id': deviceId,
      'command': command,
      if (transport != null) 'prefer_transport': transport,
    };
    final raw = await _c.request('POST', '/api/v1/commands', body: body);
    return CommandAck.fromJson(Map<String, dynamic>.from(raw as Map));
  }

  Future<Map<String, dynamic>> schemas() async {
    final raw = await _c.request('GET', '/api/v1/canonical/schemas');
    return Map<String, dynamic>.from(raw as Map);
  }

  /// Product-scoped command support matrix. Canonical schemas are vocabulary
  /// only; this endpoint is the SSoT for whether a command should be shown or
  /// attempted for a product/adapter/device.
  Future<Map<String, dynamic>> matrix({
    String? deviceId,
    String? adapterName,
    String? productSlug,
    bool includeBlocked = false,
  }) async {
    final raw = await _c.request('GET', '/api/v1/command-matrix', query: {
      if (deviceId != null) 'device_id': deviceId,
      if (adapterName != null) 'adapter_name': adapterName,
      if (productSlug != null) 'product_slug': productSlug,
      'include_blocked': includeBlocked,
    });
    return Map<String, dynamic>.from(raw as Map);
  }

  bool supportsCommand(List<CommandMatrixEntry>? matrix, String commandName) =>
      Commands.supportsCommand(matrix, commandName);
}

class EventsResource {
  final VegoClient _c;
  EventsResource(this._c);

  Future<List<VegoEvent>> query({
    String? deviceId,
    String? kind,
    DateTime? since,
    DateTime? until,
    int? limit,
    int? offset,
  }) async {
    final raw = await _c.request('GET', '/api/v1/events', query: {
      if (deviceId != null) 'device_id': deviceId,
      if (kind != null) 'kind': kind,
      if (since != null) 'since': since.toUtc().toIso8601String(),
      if (until != null) 'until': until.toUtc().toIso8601String(),
      if (limit != null) 'limit': limit,
      if (offset != null) 'offset': offset,
    });
    return (raw as List)
        .map((j) => VegoEvent.fromJson(Map<String, dynamic>.from(j as Map)))
        .toList();
  }
}

class VendorsResource {
  final VegoClient _c;
  VendorsResource(this._c);

  Future<List<VendorAdapter>> list() async {
    final raw = await _c.request('GET', '/api/v1/vendors');
    return (raw as List)
        .map((j) => VendorAdapter.fromJson(Map<String, dynamic>.from(j as Map)))
        .toList();
  }

  Future<VendorCatalog> catalog(String name) async {
    final raw = await _c.request(
        'GET', '/api/v1/vendors/${Uri.encodeComponent(name)}/catalog');
    return VendorCatalog.fromJson(Map<String, dynamic>.from(raw as Map));
  }
}

class HealthResource {
  final VegoClient _c;
  HealthResource(this._c);

  Future<Map<String, dynamic>> healthz() async => Map<String, dynamic>.from(
      await _c.request('GET', '/api/v1/healthz') as Map);
  Future<Map<String, dynamic>> readyz() async => Map<String, dynamic>.from(
      await _c.request('GET', '/api/v1/readyz') as Map);
}

class StatusResource {
  final VegoClient _c;
  StatusResource(this._c);

  /// GET /api/v1/status — engine subsystems + adapters + protocols.
  Future<Map<String, dynamic>> get() async => Map<String, dynamic>.from(
      await _c.request('GET', '/api/v1/status') as Map);
}

class OtaResource {
  final VegoClient _c;
  OtaResource(this._c);

  Future<List<Map<String, dynamic>>> list() async {
    final raw = await _c.request('GET', '/api/v1/ota/firmware');
    return (raw as List)
        .map((j) => Map<String, dynamic>.from(j as Map))
        .toList();
  }

  /// Upload a firmware blob. The 64 MiB server cap is enforced via the
  /// underlying HTTP request — larger files raise [VegoException] with
  /// status 413.
  Future<Map<String, dynamic>> upload({
    required String vendor,
    required String hardwareType,
    required String version,
    required List<int> bytes,
    String? filename,
    String? notes,
  }) async {
    final uri = Uri.parse(
        '${_c.baseUrl.replaceAll(RegExp(r'/+$'), '')}/api/v1/ota/firmware');
    final req = http.MultipartRequest('POST', uri);
    if (_c.token != null) {
      req.headers['Authorization'] = 'Bearer ${_c.token}';
    }
    req.fields['vendor'] = vendor;
    req.fields['hardware_type'] = hardwareType;
    req.fields['version'] = version;
    if (notes != null) req.fields['notes'] = notes;
    req.files.add(http.MultipartFile.fromBytes(
      'file',
      bytes,
      filename: filename ?? '$vendor-$version.bin',
    ));
    final streamed = await req.send().timeout(_c.timeout);
    final res = await http.Response.fromStream(streamed);
    final isJson = (res.headers['content-type'] ?? '').contains('json');
    final parsed =
        isJson && res.body.isNotEmpty ? jsonDecode(res.body) : res.body;
    if (res.statusCode < 200 || res.statusCode >= 300) {
      final detail = _errorDetail(parsed, res.reasonPhrase ?? 'upload failed');
      throw VegoException(res.statusCode, detail, parsed);
    }
    return Map<String, dynamic>.from(parsed as Map);
  }

  Future<List<Map<String, dynamic>>> jobs() async {
    final raw = await _c.request('GET', '/api/v1/ota/jobs');
    return (raw as List)
        .map((j) => Map<String, dynamic>.from(j as Map))
        .toList();
  }
}

class SimulatorsResource {
  final VegoClient _c;
  SimulatorsResource(this._c);

  Future<List<Map<String, dynamic>>> list() async {
    final raw = await _c.request('GET', '/api/v1/simulators');
    return (raw as List)
        .map((j) => Map<String, dynamic>.from(j as Map))
        .toList();
  }

  /// Spawn one or more virtual devices. Ops + test only — never in
  /// customer code paths.
  Future<Map<String, dynamic>> spawn({
    required String vendor, // "omni" | "tbit"
    required String transport, // "tcp" | "tcp_binary" | "mqtt"
    required String kind, // "scooter" | "ebike" | "horselock"
    required int count,
    List<double>? bbox, // [south, west, north, east]
    String? scenario,
  }) async {
    final body = {
      'vendor': vendor,
      'transport': transport,
      'kind': kind,
      'count': count,
      if (bbox != null) 'bbox': bbox,
      if (scenario != null) 'scenario': scenario,
    };
    final raw =
        await _c.request('POST', '/api/v1/simulators/spawn', body: body);
    return Map<String, dynamic>.from(raw as Map);
  }

  Future<Map<String, dynamic>> stop(String id) async {
    final raw = await _c.request(
        'DELETE', '/api/v1/simulators/${Uri.encodeComponent(id)}');
    return Map<String, dynamic>.from(raw as Map);
  }
}

/// Admin-only surface — minting / revoking API keys, managing webhooks,
/// triggering engine-side maintenance.
class AdminResource {
  final VegoClient _c;
  AdminResource(this._c);

  late final ApiKeysSubResource apiKeys = ApiKeysSubResource(_c);
  late final WebhooksSubResource webhooks = WebhooksSubResource(_c);
  late final ServicesSubResource services = ServicesSubResource(_c);
}

class ApiKeysSubResource {
  final VegoClient _c;
  ApiKeysSubResource(this._c);

  /// Mint an API key.
  ///
  /// Pass [role] (one of the curated preset names from [roles]) for a
  /// vetted scope bundle, or [scopes] for hand-picked permissions, or
  /// both — the engine merges them with no duplicates.
  ///
  /// The full ``vego_iot_…`` token is in the response **only at
  /// creation time**; persist it immediately.
  Future<Map<String, dynamic>> create({
    required String name,
    String? role,
    List<String> scopes = const [],
    String? expiresAt,
  }) async {
    final body = <String, dynamic>{
      'name': name,
      if (role != null) 'role': role,
      if (scopes.isNotEmpty) 'scopes': scopes,
      if (expiresAt != null) 'expires_at': expiresAt,
    };
    final raw = await _c.request('POST', '/api/v1/admin/api-keys', body: body);
    return Map<String, dynamic>.from(raw as Map);
  }

  Future<List<Map<String, dynamic>>> list() async {
    final raw = await _c.request('GET', '/api/v1/admin/api-keys');
    return (raw as List)
        .map((j) => Map<String, dynamic>.from(j as Map))
        .toList();
  }

  Future<Map<String, dynamic>> revoke(String id) async {
    final raw = await _c.request(
        'DELETE', '/api/v1/admin/api-keys/${Uri.encodeComponent(id)}');
    return Map<String, dynamic>.from(raw as Map);
  }

  Future<List<String>> scopes() async {
    final raw = await _c.request('GET', '/api/v1/admin/api-keys/scopes');
    return List<String>.from(raw as List);
  }

  /// Curated role presets — each is a labelled bundle of scopes used by
  /// the SPA's "New API Key" picker. Use this to render the same picker
  /// in your own admin UI.
  Future<List<Map<String, dynamic>>> roles() async {
    final raw = await _c.request('GET', '/api/v1/admin/api-keys/roles');
    return (raw as List)
        .map((j) => Map<String, dynamic>.from(j as Map))
        .toList();
  }

  /// Permission groups — scopes organised by resource (devices / events
  /// / commands / OTA / admin). Drives the grouped fine-tuning view.
  Future<List<Map<String, dynamic>>> permissions() async {
    final raw = await _c.request('GET', '/api/v1/admin/api-keys/permissions');
    return (raw as List)
        .map((j) => Map<String, dynamic>.from(j as Map))
        .toList();
  }
}

class WebhooksSubResource {
  final VegoClient _c;
  WebhooksSubResource(this._c);

  Future<Map<String, dynamic>> create({
    required String name,
    required String url,
    List<String> eventFilter = const [],
    String? secret,
    bool active = true,
  }) async {
    final body = {
      'name': name,
      'url': url,
      'event_filter': eventFilter,
      'active': active,
      if (secret != null) 'secret': secret,
    };
    final raw = await _c.request('POST', '/api/v1/admin/webhooks', body: body);
    return Map<String, dynamic>.from(raw as Map);
  }

  Future<List<Map<String, dynamic>>> list() async {
    final raw = await _c.request('GET', '/api/v1/admin/webhooks');
    return (raw as List)
        .map((j) => Map<String, dynamic>.from(j as Map))
        .toList();
  }

  Future<Map<String, dynamic>> update(
      String id, Map<String, dynamic> patch) async {
    final raw = await _c.request(
        'PATCH', '/api/v1/admin/webhooks/${Uri.encodeComponent(id)}',
        body: patch);
    return Map<String, dynamic>.from(raw as Map);
  }

  Future<void> delete(String id) async {
    await _c.request(
        'DELETE', '/api/v1/admin/webhooks/${Uri.encodeComponent(id)}');
  }

  Future<List<Map<String, dynamic>>> deliveries({
    String? since,
    String? webhookId,
    int? minAttempt,
    int? limit,
  }) async {
    final raw =
        await _c.request('GET', '/api/v1/admin/webhooks/deliveries', query: {
      if (since != null) 'since': since,
      if (webhookId != null) 'webhook_id': webhookId,
      if (minAttempt != null) 'min_attempt': minAttempt,
      if (limit != null) 'limit': limit,
    });
    return (raw as List)
        .map((j) => Map<String, dynamic>.from(j as Map))
        .toList();
  }
}

class ServicesSubResource {
  final VegoClient _c;
  ServicesSubResource(this._c);

  Future<Map<String, dynamic>> mqttReconnect() async =>
      Map<String, dynamic>.from(await _c.request(
          'POST', '/api/v1/admin/services/mqtt/reconnect') as Map);
  Future<Map<String, dynamic>> pluginsReload() async =>
      Map<String, dynamic>.from(await _c.request(
          'POST', '/api/v1/admin/services/plugins/reload') as Map);
  Future<Map<String, dynamic>> cacheClear() async => Map<String, dynamic>.from(
      await _c.request('POST', '/api/v1/admin/services/cache/clear') as Map);
  Future<Map<String, dynamic>> webhooksFlush() async =>
      Map<String, dynamic>.from(await _c.request(
          'POST', '/api/v1/admin/services/webhooks/flush') as Map);
}

String _errorDetail(Object? body, String fallback) {
  if (body is! Map) return fallback;
  final detail = body['detail'];
  if (detail is String) return detail;
  if (detail is Map) {
    final message = detail['message'];
    final error = detail['error'];
    if (message is String) return message;
    if (error is String) return error;
  }
  final message = body['message'];
  final error = body['error'];
  if (message is String) return message;
  if (error is String) return error;
  return fallback;
}
