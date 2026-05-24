/**
 * Barrel for panel and operations resources that are also exposed as
 * first-class properties on ``VegoClient``.
 */

export { MeResource } from "./me.js";
export type { MeOut, AuditRow, AuditPage, DataExport, DeleteAck } from "./me.js";

export { MaintenanceResource } from "./maintenance.js";
export type {
  MaintenanceTask,
  MaintenanceStatus,
  MaintenanceCreate,
  MaintenancePatch,
  MaintenanceListResponse,
} from "./maintenance.js";

export { NotificationsResource } from "./notifications.js";
export type {
  NotificationItem,
  NotificationKind,
  NotificationSeverity,
  NotificationListResponse,
  NotificationAck,
  AckOutcome,
  MyAcksPage,
  UnackedPage,
  PersistentAckRequest,
} from "./notifications.js";

export { OperatorsResource } from "./operators.js";
export type {
  Operator,
  OperatorInvite,
  OperatorPatch,
  OperatorListResponse,
} from "./operators.js";

export { ReportsResource } from "./reports.js";
export type {
  ReportDef,
  ReportParamDef,
  ReportListResponse,
  ReportJsonResponse,
} from "./reports.js";

export { TenantsResource } from "./tenants.js";
export type { Tenant, TenantQuotaPatch, TenantListResponse } from "./tenants.js";

export { ProductsResource } from "./products.js";
export type {
  Product,
  ProductBindingOut,
  ProductSmartRuleOut,
  ProductDocOut,
  ProductCatalogResponse,
  ProductLifecycle,
  DataClassification,
} from "./products.js";

export { OtaCampaignsResource } from "./ota-campaigns.js";
export type {
  OtaCampaign,
  OtaCampaignDevice,
  OtaCampaignStatus,
  OtaCampaignCreate,
  OtaCampaignListResponse,
  OtaCampaignDeviceListResponse,
} from "./ota-campaigns.js";

export { GeofencesResource } from "./geofences.js";
export type {
  Geofence,
  GeofenceInput,
  GeofenceListResponse,
  GeofenceSimulateInput,
  GeofenceSimulateResult,
  GeofenceStatus,
} from "./geofences.js";

export { AuditResource } from "./audit.js";
export type { AuditResponse } from "./audit.js";
