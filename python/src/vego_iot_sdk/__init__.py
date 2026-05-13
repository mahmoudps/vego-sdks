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
from .ws import EventStream

# ---- errors -----------------------------------------------------------

from .errors import (
    VegoError,
    VegoAuthError,
    VegoNotFoundError,
    VegoRateLimitError,
    VegoServerError,
)

# ---- webhook verification --------------------------------------------

from .lib.webhooks import VerifyResult, verify_webhook_signature
from .helpers.webhook import VerifiedWebhookEvent, parse_webhook_event

# ---- helpers ---------------------------------------------------------

from .helpers.paginate import collect, paginate
from .helpers.retry import RetryPolicy, default_retry_on, retry, with_retry

# ---- canonical types (re-export for typed callers) -------------------

from .types import (
    ApiKey,
    ApiKeyRolePreset,
    ApiKeySummary,
    AuditRow,
    AuthSession,
    CanonicalCommand,
    CanonicalEvent,
    Command,
    CommandAck,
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
    UUID,
    VendorAdapter,
    VendorCatalog,
    VendorCatalogEntry,
    VendorCatalogParameter,
    VendorCatalogVoice,
    Webhook,
    WebhookDelivery,
)

__version__ = "0.1.1"

__all__ = [
    # Client + transport
    "VegoClient",
    "EventStream",
    # Errors
    "VegoError",
    "VegoAuthError",
    "VegoNotFoundError",
    "VegoRateLimitError",
    "VegoServerError",
    # Webhook verification
    "VerifyResult",
    "verify_webhook_signature",
    "VerifiedWebhookEvent",
    "parse_webhook_event",
    # Helpers
    "collect",
    "paginate",
    "RetryPolicy",
    "default_retry_on",
    "retry",
    "with_retry",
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
    "DataClassification",
    "Device",
    "DeviceKind",
    "DeviceSession",
    "DevicesQuery",
    "Event",
    "EventKind",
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
    "SimRun",
    "SimSpawnRequest",
    "TargetMode",
    "Tenant",
    "TransportKind",
    "UUID",
    "VendorAdapter",
    "VendorCatalog",
    "VendorCatalogEntry",
    "VendorCatalogParameter",
    "VendorCatalogVoice",
    "Webhook",
    "WebhookDelivery",
    # Version
    "__version__",
]
