/// `vego_iot` — official Flutter / Dart SDK for the Vego IoT Engine.
///
/// One client class ([VegoClient]) exposes every documented `/api/v1/*`
/// endpoint via typed resources, plus a [VegoClient.stream] method that
/// returns a hot [Stream] of canonical events backed by an
/// auto-reconnecting WebSocket.
///
/// Universal across vendors — the canonical command set covers Omni
/// (TCP/MQTT/BLE) and TBIT (binary TCP). Future vendor adapters surface
/// here transparently as long as they implement the engine's
/// `VendorAdapter` protocol.
library vego_iot;

export 'src/client.dart' show VegoClient, VegoException;
export 'src/models.dart';
export 'src/ws.dart' show VegoStreamFilter;
