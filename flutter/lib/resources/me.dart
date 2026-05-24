/// `/me/*` — self-service operator surface (RFC §13.2).
///
/// Every method here is authenticated but NOT admin-only. The
/// `delete()` call only **schedules** a soft-delete; it does not drop
/// the row.
library;

import '../src/client.dart';

class MeResource {
  final VegoClient _c;

  MeResource(this._c);

  /// GET /api/v1/me — current principal + role badge.
  Future<Map<String, dynamic>> get() async {
    final raw = await _c.request('GET', '/api/v1/me');
    return Map<String, dynamic>.from(raw as Map);
  }

  /// GET /api/v1/me/audit — audit rows where `actor_id == me`.
  /// Engine caps [limit] at 200.
  Future<Map<String, dynamic>> audit({int? limit}) async {
    final raw = await _c.request('GET', '/api/v1/me/audit', query: {
      if (limit != null) 'limit': limit,
    });
    return Map<String, dynamic>.from(raw as Map);
  }

  /// POST /api/v1/me/data-export — synchronous JSON dump capped at
  /// 10k rows. Check `truncated` and `async_tracker` for the async flow.
  Future<Map<String, dynamic>> dataExport() async {
    final raw = await _c.request('POST', '/api/v1/me/data-export');
    return Map<String, dynamic>.from(raw as Map);
  }

  /// POST /api/v1/me/delete — schedule a 30-day soft-delete.
  ///
  /// Does NOT actually delete the operator's row; writes an audit
  /// marker that a future scheduled job consumes after the grace period.
  Future<Map<String, dynamic>> delete({String? reason}) async {
    final raw = await _c.request(
      'POST',
      '/api/v1/me/delete',
      body: reason != null ? {'reason': reason} : <String, dynamic>{},
    );
    return Map<String, dynamic>.from(raw as Map);
  }
}
