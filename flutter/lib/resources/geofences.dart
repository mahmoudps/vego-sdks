/// `/geofences/*` — operator-managed fence catalogue (RFC §13.2).
///
/// `polygon` is a GeoJSON Polygon or MultiPolygon — verbatim payload.
library;

import '../src/client.dart';

class GeofencesResource {
  final VegoClient _c;

  GeofencesResource(this._c);

  /// GET /api/v1/geofences — every fence on the tenant.
  Future<List<Map<String, dynamic>>> list() async {
    final raw = await _c.request('GET', '/api/v1/geofences');
    final map = raw is Map ? Map<String, dynamic>.from(raw) : <String, dynamic>{};
    final data = map['data'];
    if (data is! List) return <Map<String, dynamic>>[];
    return data.map((j) => Map<String, dynamic>.from(j as Map)).toList();
  }

  /// GET /api/v1/geofences/{id} — one saved geofence.
  Future<Map<String, dynamic>> get(String id) async {
    final raw = await _c.request(
      'GET',
      '/api/v1/geofences/${Uri.encodeComponent(id)}',
    );
    return Map<String, dynamic>.from(raw as Map);
  }

  /// GET /api/v1/geofences/status — live device/zone measurements.
  Future<List<Map<String, dynamic>>> status() async {
    final raw = await _c.request('GET', '/api/v1/geofences/status');
    return (raw as List).map((j) => Map<String, dynamic>.from(j as Map)).toList();
  }

  /// GET /api/v1/geofences/{id}/status — live measurements for one zone.
  Future<List<Map<String, dynamic>>> statusFor(String id) async {
    final raw = await _c.request(
      'GET',
      '/api/v1/geofences/${Uri.encodeComponent(id)}/status',
    );
    return (raw as List).map((j) => Map<String, dynamic>.from(j as Map)).toList();
  }

  /// POST /api/v1/geofences/{id}/simulate — dry-run a point or device
  /// against saved rules without dispatching actions.
  Future<Map<String, dynamic>> simulate(
    String id, {
    String? deviceId,
    double? lat,
    double? lng,
    double? speedKmh,
    double? dwellSeconds,
  }) async {
    final raw = await _c.request(
      'POST',
      '/api/v1/geofences/${Uri.encodeComponent(id)}/simulate',
      body: {
        if (deviceId != null) 'device_id': deviceId,
        if (lat != null) 'lat': lat,
        if (lng != null) 'lng': lng,
        if (speedKmh != null) 'speed_kmh': speedKmh,
        if (dwellSeconds != null) 'dwell_seconds': dwellSeconds,
      },
    );
    return Map<String, dynamic>.from(raw as Map);
  }

  /// POST /api/v1/geofences — create a fence.
  Future<Map<String, dynamic>> create({
    required String name,
    required Map<String, dynamic> polygon,
    Map<String, dynamic>? tags,
    bool? enabled,
    Map<String, dynamic>? shapeMeta,
    List<Map<String, dynamic>>? rules,
  }) async {
    final raw = await _c.request('POST', '/api/v1/geofences', body: {
      'name': name,
      'polygon': polygon,
      if (tags != null) 'tags': tags,
      if (enabled != null) 'enabled': enabled,
      if (shapeMeta != null) 'shape_meta': shapeMeta,
      if (rules != null) 'rules': rules,
    });
    return Map<String, dynamic>.from(raw as Map);
  }

  /// PATCH /api/v1/geofences/{id} — full-shape update (PATCH is a
  /// replace server-side).
  Future<Map<String, dynamic>> update(
    String id, {
    required String name,
    required Map<String, dynamic> polygon,
    Map<String, dynamic>? tags,
    bool? enabled,
    Map<String, dynamic>? shapeMeta,
    List<Map<String, dynamic>>? rules,
    String? ifMatch,
  }) async {
    final raw = await _c.request(
      'PATCH',
      '/api/v1/geofences/${Uri.encodeComponent(id)}',
      headers: ifMatch != null ? {'If-Match': ifMatch} : null,
      body: {
        'name': name,
        'polygon': polygon,
        if (tags != null) 'tags': tags,
        if (enabled != null) 'enabled': enabled,
        if (shapeMeta != null) 'shape_meta': shapeMeta,
        if (rules != null) 'rules': rules,
      },
    );
    return Map<String, dynamic>.from(raw as Map);
  }

  /// DELETE /api/v1/geofences/{id} — hard delete.
  Future<Map<String, dynamic>> delete(String id, {String? ifMatch}) async {
    final raw = await _c.request(
      'DELETE',
      '/api/v1/geofences/${Uri.encodeComponent(id)}',
      headers: ifMatch != null ? {'If-Match': ifMatch} : null,
    );
    if (raw == null) return {'status': 'deleted'};
    return Map<String, dynamic>.from(raw as Map);
  }
}
