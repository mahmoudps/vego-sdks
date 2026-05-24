/// `/maintenance/*` — operator-owned maintenance task ledger
/// (RFC §13.2).
library;

import '../src/client.dart';

class MaintenanceResource {
  final VegoClient _c;

  MaintenanceResource(this._c);

  /// GET /api/v1/maintenance — every task on the tenant.
  Future<List<Map<String, dynamic>>> list() async {
    final raw = await _c.request('GET', '/api/v1/maintenance');
    final map = raw is Map ? Map<String, dynamic>.from(raw) : <String, dynamic>{};
    final data = map['data'];
    if (data is! List) return <Map<String, dynamic>>[];
    return data.map((j) => Map<String, dynamic>.from(j as Map)).toList();
  }

  /// POST /api/v1/maintenance — open a new task.
  Future<Map<String, dynamic>> create({
    required String deviceId,
    required String reason,
    String? scheduledFor,
  }) async {
    final raw = await _c.request('POST', '/api/v1/maintenance', body: {
      'device_id': deviceId,
      'reason': reason,
      if (scheduledFor != null) 'scheduled_for': scheduledFor,
    });
    return Map<String, dynamic>.from(raw as Map);
  }

  /// PATCH /api/v1/maintenance/{id} — partial update.
  Future<Map<String, dynamic>> update(
    String id,
    Map<String, dynamic> patch,
  ) async {
    final raw = await _c.request(
      'PATCH',
      '/api/v1/maintenance/${Uri.encodeComponent(id)}',
      body: patch,
    );
    return Map<String, dynamic>.from(raw as Map);
  }

  /// POST /api/v1/maintenance/{id}/close — terminal transition;
  /// idempotent.
  Future<Map<String, dynamic>> close(String id) async {
    final raw = await _c.request(
      'POST',
      '/api/v1/maintenance/${Uri.encodeComponent(id)}/close',
    );
    return Map<String, dynamic>.from(raw as Map);
  }
}
