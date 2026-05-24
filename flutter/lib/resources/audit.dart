/// `/audit` — admin audit log (RFC §13.2). Tenant-wide visibility.
///
/// Operators wanting only their own trail should use `MeResource.audit`.
library;

import '../src/client.dart';

class AuditResource {
  final VegoClient _c;

  AuditResource(this._c);

  /// GET /api/v1/audit — admin audit rows. Engine caps `limit` at 1000.
  Future<Map<String, dynamic>> list({int limit = 200}) async {
    final raw = await _c.request('GET', '/api/v1/audit', query: {
      'limit': limit,
    });
    return Map<String, dynamic>.from(raw as Map);
  }
}
