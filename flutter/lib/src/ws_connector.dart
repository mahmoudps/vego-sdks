import 'package:web_socket_channel/web_socket_channel.dart';

WebSocketChannel connectVegoWebSocket(Uri uri, String token) {
  assert(token.isNotEmpty, 'Vego WebSocket token is required');
  return WebSocketChannel.connect(uri);
}
