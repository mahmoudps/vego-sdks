"""Resource modules — one per top-level engine endpoint group.

Each class is attached to :class:`VegoClient` as a typed namespace
(``client.devices``, ``client.commands``, …). Resources may also be
instantiated directly with an existing client::

    from vego_iot_sdk import VegoClient
    from vego_iot_sdk.resources import MeResource

    me = await MeResource(client).get()
"""

from .admin import AdminResource
from .audit import AuditResource
from .auth import AuthResource
from .commands import CommandsResource
from .devices import DevicesResource
from .events import EventsResource
from .geofences import GeofencesResource
from .health import HealthResource
from .maintenance import MaintenanceResource
from .me import MeResource
from .notifications import NotificationsResource
from .operators import OperatorsResource
from .ota import OtaResource
from .ota_campaigns import OtaCampaignsResource
from .products import ProductsResource
from .reports import ReportsResource
from .simulators import SimulatorsResource
from .status import StatusResource
from .tenants import TenantsResource
from .vendors import VendorsResource
from .webhooks import WebhooksResource

__all__ = [
    "AdminResource",
    "AuditResource",
    "AuthResource",
    "CommandsResource",
    "DevicesResource",
    "EventsResource",
    "GeofencesResource",
    "HealthResource",
    "MaintenanceResource",
    "MeResource",
    "NotificationsResource",
    "OperatorsResource",
    "OtaCampaignsResource",
    "OtaResource",
    "ProductsResource",
    "ReportsResource",
    "SimulatorsResource",
    "StatusResource",
    "TenantsResource",
    "VendorsResource",
    "WebhooksResource",
]
