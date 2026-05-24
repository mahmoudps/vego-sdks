/// WebSocket event stream with exponential-backoff reconnect.
///
/// Returns a hot `Stream<VegoEvent>` — callers attach via `.listen()` and
/// can `.cancel()` to release the underlying socket. The stream survives
/// transient disconnects (network drops, server restarts) by reconnecting
/// after 1 s → 30 s capped backoff, replaying the subscription filter
/// every time, so no events are missed across reconnects (engine emits
/// a backlog catch-up on each session start).

import 'dart:async';
import 'dart:convert';

import 'package:web_socket_channel/web_socket_channel.dart';
import 'package:meta/meta.dart';

import 'models.dart';
import 'ws_connector.dart'
    if (dart.library.io) 'ws_connector_io.dart'
    if (dart.library.html) 'ws_connector_html.dart';

@immutable
class VegoStreamFilter {
  /// Restrict the feed to these event kinds (e.g. `["location","alarm"]`).
  /// Empty / null = receive every kind.
  final List<String> kinds;
  /// Restrict to a single device id. Omit for whole-fleet.
  final String? deviceId;
  /// Initial reconnect delay; doubles up to 30 s.
  final Duration initialBackoff;
  /// Hard stop after this many failed attempts (`null` = infinite).
  final int? maxAttempts;

  const VegoStreamFilter({
    this.kinds = const [],
    this.deviceId,
    this.initialBackoff = const Duration(seconds: 1),
    this.maxAttempts,
  });
}

Stream<VegoEvent> openVegoStream({
  required String baseUrl,
  required String token,
  VegoStreamFilter filter = const VegoStreamFilter(),
}) {
  final controller = StreamController<VegoEvent>();
  WebSocketChannel? channel;
  StreamSubscription<dynamic>? sub;
  var attempt = 0;
  var closed = false;
  Timer? reconnectTimer;

  final uri = _buildUri(baseUrl, filter);

  // Forward-declared so connect() can reference it before the function
  // literal below is reached on the closure-resolution pass.
  late final void Function() scheduleReconnect;
  late final void Function() connect;

  connect = () {
    if (closed) return;
    attempt++;
    try {
      channel = connectVegoWebSocket(uri, token);
    } catch (_) {
      scheduleReconnect();
      return;
    }
    sub = channel!.stream.listen(
      (raw) {
        attempt = 0;
        try {
          final json = jsonDecode(raw is String ? raw : utf8.decode(raw as List<int>));
          if (json is Map<String, dynamic>) {
            final ev = VegoEvent.fromJson(json);
            if (_matchesFilter(ev, filter)) {
              controller.add(ev);
            }
          }
        } catch (_) {
          // Malformed frame — drop, keep socket open.
        }
      },
      onError: (_) => scheduleReconnect(),
      onDone: scheduleReconnect,
      cancelOnError: true,
    );
  };

  scheduleReconnect = () {
    if (closed) return;
    if (filter.maxAttempts != null && attempt >= filter.maxAttempts!) {
      closed = true;
      controller.close();
      return;
    }
    final delayMs = (filter.initialBackoff.inMilliseconds * (1 << (attempt - 1)))
        .clamp(filter.initialBackoff.inMilliseconds, 30000);
    reconnectTimer?.cancel();
    reconnectTimer = Timer(Duration(milliseconds: delayMs), connect);
  };

  controller.onCancel = () async {
    closed = true;
    reconnectTimer?.cancel();
    await sub?.cancel();
    await channel?.sink.close();
  };

  // Kick off the first connect on the microtask queue so subscribers can
  // attach before the controller receives its first event.
  scheduleMicrotask(connect);
  return controller.stream;
}

Uri _buildUri(String baseUrl, VegoStreamFilter filter) {
  final wsBase = baseUrl.replaceFirst(RegExp(r'^http'), 'ws').replaceAll(RegExp(r'/+$'), '');
  return Uri.parse('$wsBase/ws').replace(queryParameters: {
    if (filter.kinds.length == 1) 'subscribe': filter.kinds.single,
  });
}

bool _matchesFilter(VegoEvent ev, VegoStreamFilter filter) {
  if (filter.kinds.isNotEmpty && !filter.kinds.contains(ev.kind)) {
    return false;
  }
  if (filter.deviceId != null && ev.deviceId != filter.deviceId) {
    return false;
  }
  return true;
}
