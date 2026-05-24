/// `/ota/campaigns/*` — wave-based OTA orchestration (RFC §30).
///
/// Lifecycle: `draft → running ⇄ paused → completed | aborted`. Use
/// `rollback()` to flip every completed device back to the previous
/// firmware.
library;

import '../src/client.dart';

class OtaCampaignsResource {
  final VegoClient _c;

  OtaCampaignsResource(this._c);

  /// GET /api/v1/ota/campaigns — list, optionally filtered by status.
  Future<List<Map<String, dynamic>>> list({String? statusFilter}) async {
    final raw = await _c.request('GET', '/api/v1/ota/campaigns', query: {
      if (statusFilter != null) 'status_filter': statusFilter,
    });
    final map = raw is Map ? Map<String, dynamic>.from(raw) : <String, dynamic>{};
    final data = map['data'];
    if (data is! List) return <Map<String, dynamic>>[];
    return data.map((j) => Map<String, dynamic>.from(j as Map)).toList();
  }

  /// POST /api/v1/ota/campaigns — draft a new campaign.
  Future<Map<String, dynamic>> create({
    required String name,
    required String firmwareImageId,
    Map<String, dynamic>? targetFilter,
    Map<String, dynamic>? rolloutPolicy,
  }) async {
    final raw = await _c.request('POST', '/api/v1/ota/campaigns', body: {
      'name': name,
      'firmware_image_id': firmwareImageId,
      if (targetFilter != null) 'target_filter': targetFilter,
      if (rolloutPolicy != null) 'rollout_policy': rolloutPolicy,
    });
    return Map<String, dynamic>.from(raw as Map);
  }

  /// GET /api/v1/ota/campaigns/{id} — one campaign.
  Future<Map<String, dynamic>> get(String id) async {
    final raw = await _c.request(
      'GET',
      '/api/v1/ota/campaigns/${Uri.encodeComponent(id)}',
    );
    return Map<String, dynamic>.from(raw as Map);
  }

  /// GET /api/v1/ota/campaigns/{id}/devices — per-device rollout state.
  Future<List<Map<String, dynamic>>> devices(String id) async {
    final raw = await _c.request(
      'GET',
      '/api/v1/ota/campaigns/${Uri.encodeComponent(id)}/devices',
    );
    final map = raw is Map ? Map<String, dynamic>.from(raw) : <String, dynamic>{};
    final data = map['data'];
    if (data is! List) return <Map<String, dynamic>>[];
    return data.map((j) => Map<String, dynamic>.from(j as Map)).toList();
  }

  Future<Map<String, dynamic>> start(String id) => _lifecycle(id, 'start');
  Future<Map<String, dynamic>> pause(String id) => _lifecycle(id, 'pause');
  Future<Map<String, dynamic>> resume(String id) => _lifecycle(id, 'resume');
  Future<Map<String, dynamic>> abort(String id) => _lifecycle(id, 'abort');
  Future<Map<String, dynamic>> rollback(String id) =>
      _lifecycle(id, 'rollback');

  Future<Map<String, dynamic>> _lifecycle(String id, String action) async {
    final raw = await _c.request(
      'POST',
      '/api/v1/ota/campaigns/${Uri.encodeComponent(id)}/$action',
    );
    return Map<String, dynamic>.from(raw as Map);
  }
}
