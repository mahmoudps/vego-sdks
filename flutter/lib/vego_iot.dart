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
export 'resources/audit.dart' show AuditResource;
export 'resources/geofences.dart' show GeofencesResource;
export 'resources/maintenance.dart' show MaintenanceResource;
export 'resources/me.dart' show MeResource;
export 'resources/notifications.dart' show NotificationsResource;
export 'resources/operators.dart' show OperatorsResource;
export 'resources/ota_campaigns.dart' show OtaCampaignsResource;
export 'resources/products.dart' show ProductsResource;
export 'resources/reports.dart' show ReportsResource;
export 'resources/tenants.dart' show TenantsResource;
export 'helpers/webhook.dart'
    show verifyWebhook, WebhookVerificationCode, WebhookVerificationException;
export 'lib/webhook_verifier.dart' show VerifyResult, WebhookVerifier;
