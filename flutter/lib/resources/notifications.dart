/// `/notifications/*` — unified inbox feed (RFC §14 + §25.2).
///
/// `ack()` writes a legacy transient audit row. Prefer
/// `persistentAck()` for state that survives page reloads.
library;

import '../src/client.dart';

class NotificationsResource {
  final VegoClient _c;

  NotificationsResource(this._c);

  /// GET /api/v1/notifications — merged alarm + insight feed.
  Future<Map<String, dynamic>> list({
    String? kind,
    String? since,
    bool? unreadOnly,
    int? limit,
  }) async {
    final raw = await _c.request('GET', '/api/v1/notifications', query: {
      if (kind != null) 'kind': kind,
      if (since != null) 'since': since,
      if (unreadOnly != null) 'unread_only': unreadOnly,
      if (limit != null) 'limit': limit,
    });
    return Map<String, dynamic>.from(raw as Map);
  }

  /// POST /api/v1/notifications/{id}/ack — legacy audit-row ack.
  Future<Map<String, dynamic>> ack(String id) async {
    final raw = await _c.request(
      'POST',
      '/api/v1/notifications/${Uri.encodeComponent(id)}/ack',
    );
    return Map<String, dynamic>.from(raw as Map);
  }

  /// POST /api/v1/notifications/persistent-ack — durable ack.
  Future<Map<String, dynamic>> persistentAck({
    required String eventId,
    String kind = 'alarm',
    String? deviceId,
  }) async {
    final raw = await _c.request(
      'POST',
      '/api/v1/notifications/persistent-ack',
      body: {
        'event_id': eventId,
        'kind': kind,
        if (deviceId != null) 'device_id': deviceId,
      },
    );
    return Map<String, dynamic>.from(raw as Map);
  }

  /// POST /api/v1/notifications/{event_id}/dismiss — "seen, silence
  /// forever".
  Future<Map<String, dynamic>> dismiss(String eventId) async {
    final raw = await _c.request(
      'POST',
      '/api/v1/notifications/${Uri.encodeComponent(eventId)}/dismiss',
    );
    return Map<String, dynamic>.from(raw as Map);
  }

  /// GET /api/v1/notifications/my-acks — caller's ack history.
  Future<Map<String, dynamic>> myAcks({String? since, int? limit}) async {
    final raw = await _c.request('GET', '/api/v1/notifications/my-acks',
        query: {
          if (since != null) 'since': since,
          if (limit != null) 'limit': limit,
        });
    return Map<String, dynamic>.from(raw as Map);
  }

  /// GET /api/v1/notifications/unacked — feed minus persistent acks.
  Future<Map<String, dynamic>> unacked({
    String? kind,
    String? since,
    int? limit,
  }) async {
    final raw = await _c.request('GET', '/api/v1/notifications/unacked',
        query: {
          if (kind != null) 'kind': kind,
          if (since != null) 'since': since,
          if (limit != null) 'limit': limit,
        });
    return Map<String, dynamic>.from(raw as Map);
  }
}
