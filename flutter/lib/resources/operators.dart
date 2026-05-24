/// `/operators/*` — admin user management (RFC §13.2).
library;

import '../src/client.dart';

class OperatorsResource {
  final VegoClient _c;

  OperatorsResource(this._c);

  /// GET /api/v1/operators — list every operator on the tenant.
  Future<List<Map<String, dynamic>>> list() async {
    final raw = await _c.request('GET', '/api/v1/operators');
    final map = raw is Map ? Map<String, dynamic>.from(raw) : <String, dynamic>{};
    final data = map['data'];
    if (data is! List) return <Map<String, dynamic>>[];
    return data.map((j) => Map<String, dynamic>.from(j as Map)).toList();
  }

  /// POST /api/v1/operators/invite — mail a temp-password welcome.
  Future<Map<String, dynamic>> invite({
    required String email,
    required String role,
    String? fullName,
    String? locale,
  }) async {
    final raw = await _c.request('POST', '/api/v1/operators/invite', body: {
      'email': email,
      'role': role,
      if (fullName != null) 'full_name': fullName,
      if (locale != null) 'locale': locale,
    });
    return Map<String, dynamic>.from(raw as Map);
  }

  /// PATCH /api/v1/operators/{id} — change role / display name / locale.
  Future<Map<String, dynamic>> patch(
    String id,
    Map<String, dynamic> body,
  ) async {
    final raw = await _c.request(
      'PATCH',
      '/api/v1/operators/${Uri.encodeComponent(id)}',
      body: body,
    );
    return Map<String, dynamic>.from(raw as Map);
  }

  /// DELETE /api/v1/operators/{id} — hard-revoke. Sessions drop.
  Future<Map<String, dynamic>> delete(String id) async {
    final raw = await _c.request(
      'DELETE',
      '/api/v1/operators/${Uri.encodeComponent(id)}',
    );
    if (raw == null) return {'status': 'deleted'};
    return Map<String, dynamic>.from(raw as Map);
  }
}
