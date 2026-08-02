"""``vego-iot-sdk`` — official Python SDK for the Vego IoT platform.

Async-first REST + WebSocket client with typed canonical models.
Runs on Python 3.10+, CPython, PyPy. Built on :mod:`httpx` and
:mod:`websockets`.

Quickstart::

    import asyncio
    from vego_iot_sdk import VegoClient

    async def main():
        async with VegoClient(
            base_url="https://app.iot.vego.sa",
            api_key="vego_iot_...",
        ) as vego:
            devices = await vego.devices.list(vendor="tbit")
            await vego.commands.dispatch(devices[0]["id"], {"name": "unlock"})
            async for ev in vego.stream(kinds=["location", "alarm"]):
                print(ev)

    asyncio.run(main())
"""

from __future__ import annotations

# ---- public client + transport surfaces -------------------------------
from .client import VegoClient

# ---- errors -----------------------------------------------------------
from .errors import (
    VegoAuthError,
    VegoError,
    VegoNotFoundError,
    VegoRateLimitError,
    VegoServerError,
)

# ---- helpers ---------------------------------------------------------
from .helpers.paginate import collect, paginate
from .helpers.retry import RetryPolicy, default_retry_on, retry, with_retry
from .helpers.webhook import VerifiedWebhookEvent, parse_webhook_event

# ---- webhook verification --------------------------------------------
from .lib.webhooks import VerifyResult, verify_webhook_signature

# ---- canonical types (re-export for typed callers) -------------------
from .types import (
    UUID,
    ApiKey,
    ApiKeyRolePreset,
    ApiKeySummary,
    AuditRow,
    AuthSession,
    CanonicalCommand,
    CanonicalEvent,
    Command,
    CommandAck,
    CommandAckPolicy,
    CommandMatrixEntry,
    CommandMatrixResponse,
    CommandSupportState,
    DataClassification,
    Device,
    DeviceKind,
    DeviceSession,
    DevicesQuery,
    Event,
    EventKind,
    EventsQuery,
    FirmwareImage,
    Geofence,
    ISODate,
    MaintenanceStatus,
    MaintenanceTask,
    MeOut,
    NotificationAck,
    NotificationItem,
    NotificationKind,
    NotificationSeverity,
    Operator,
    OtaCampaign,
    OtaCampaignStatus,
    OtaJob,
    PermissionGroup,
    Product,
    ProductLifecycle,
    Report,
    ReportParamDef,
    SimRun,
    SimSpawnRequest,
    TargetMode,
    Tenant,
    TransportKind,
    VendorAdapter,
    VendorCatalog,
    VendorCatalogEntry,
    VendorCatalogParameter,
    VendorCatalogVoice,
    Webhook,
    WebhookDelivery,
)
from .ws import EventStream

__version__ = "0.2.0"

__all__ = [
    "UUID",
    # Types
    "ApiKey",
    "ApiKeyRolePreset",
    "ApiKeySummary",
    "AuditRow",
    "AuthSession",
    "CanonicalCommand",
    "CanonicalEvent",
    "Command",
    "CommandAck",
    "CommandAckPolicy",
    "CommandMatrixEntry",
    "CommandMatrixResponse",
    "CommandSupportState",
    "DataClassification",
    "Device",
    "DeviceKind",
    "DeviceSession",
    "DevicesQuery",
    "Event",
    "EventKind",
    "EventStream",
    "EventsQuery",
    "FirmwareImage",
    "Geofence",
    "ISODate",
    "MaintenanceStatus",
    "MaintenanceTask",
    "MeOut",
    "NotificationAck",
    "NotificationItem",
    "NotificationKind",
    "NotificationSeverity",
    "Operator",
    "OtaCampaign",
    "OtaCampaignStatus",
    "OtaJob",
    "PermissionGroup",
    "Product",
    "ProductLifecycle",
    "Report",
    "ReportParamDef",
    "RetryPolicy",
    "SimRun",
    "SimSpawnRequest",
    "TargetMode",
    "Tenant",
    "TransportKind",
    "VegoAuthError",
    # Client + transport
    "VegoClient",
    # Errors
    "VegoError",
    "VegoNotFoundError",
    "VegoRateLimitError",
    "VegoServerError",
    "VendorAdapter",
    "VendorCatalog",
    "VendorCatalogEntry",
    "VendorCatalogParameter",
    "VendorCatalogVoice",
    "VerifiedWebhookEvent",
    # Webhook verification
    "VerifyResult",
    "Webhook",
    "WebhookDelivery",
    # Version
    "__version__",
    # Helpers
    "collect",
    "default_retry_on",
    "paginate",
    "parse_webhook_event",
    "retry",
    "verify_webhook_signature",
    "with_retry",
]
