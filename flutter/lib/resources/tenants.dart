/// `/tenants/*` — admin tenant management (RFC §16).
library;

import '../src/client.dart';

class TenantsResource {
  final VegoClient _c;

  TenantsResource(this._c);

  /// GET /api/v1/tenants — every tenant the caller can see.
  Future<List<Map<String, dynamic>>> list() async {
    final raw = await _c.request('GET', '/api/v1/tenants');
    final map = raw is Map ? Map<String, dynamic>.from(raw) : <String, dynamic>{};
    final data = map['data'];
    if (data is! List) return <Map<String, dynamic>>[];
    return data.map((j) => Map<String, dynamic>.from(j as Map)).toList();
  }

  /// GET /api/v1/tenants/{slug} — tenant detail.
  Future<Map<String, dynamic>> get(String slug) async {
    final raw = await _c.request(
      'GET',
      '/api/v1/tenants/${Uri.encodeComponent(slug)}',
    );
    return Map<String, dynamic>.from(raw as Map);
  }

  /// PATCH /api/v1/tenants/{slug} — adjust quotas. Only `quota` is
  /// mutable; the rest is read-only metadata.
  Future<Map<String, dynamic>> patch(
    String slug, {
    required Map<String, num> quota,
  }) async {
    final raw = await _c.request(
      'PATCH',
      '/api/v1/tenants/${Uri.encodeComponent(slug)}',
      body: {'quota': quota},
    );
    return Map<String, dynamic>.from(raw as Map);
  }
}
