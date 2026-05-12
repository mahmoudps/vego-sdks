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

  /// POST /api/v1/geofences — create a fence.
  Future<Map<String, dynamic>> create({
    required String name,
    required Map<String, dynamic> polygon,
    Map<String, dynamic>? tags,
  }) async {
    final raw = await _c.request('POST', '/api/v1/geofences', body: {
      'name': name,
      'polygon': polygon,
      if (tags != null) 'tags': tags,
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
  }) async {
    final raw = await _c.request(
      'PATCH',
      '/api/v1/geofences/${Uri.encodeComponent(id)}',
      body: {
        'name': name,
        'polygon': polygon,
        if (tags != null) 'tags': tags,
      },
    );
    return Map<String, dynamic>.from(raw as Map);
  }

  /// DELETE /api/v1/geofences/{id} — hard delete.
  Future<Map<String, dynamic>> delete(String id) async {
    final raw = await _c.request(
      'DELETE',
      '/api/v1/geofences/${Uri.encodeComponent(id)}',
    );
    if (raw == null) return {'status': 'deleted'};
    return Map<String, dynamic>.from(raw as Map);
  }
}
