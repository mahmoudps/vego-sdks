<?php

declare(strict_types=1);

namespace Vego\Iot\Laravel\Facades;

use Illuminate\Support\Facades\Facade;
use Vego\Iot\Resources\AdminResource;
use Vego\Iot\Resources\Audit;
use Vego\Iot\Resources\AuthResource;
use Vego\Iot\Resources\CommandsResource;
use Vego\Iot\Resources\DevicesResource;
use Vego\Iot\Resources\EventsResource;
use Vego\Iot\Resources\Geofences;
use Vego\Iot\Resources\HealthResource;
use Vego\Iot\Resources\Maintenance;
use Vego\Iot\Resources\Me;
use Vego\Iot\Resources\Notifications;
use Vego\Iot\Resources\Operators;
use Vego\Iot\Resources\OtaCampaigns;
use Vego\Iot\Resources\OtaResource;
use Vego\Iot\Resources\Products;
use Vego\Iot\Resources\Reports;
use Vego\Iot\Resources\SimulatorsResource;
use Vego\Iot\Resources\StatusResource;
use Vego\Iot\Resources\Tenants;
use Vego\Iot\Resources\VendorsResource;

/**
 * Static facade — re-exports every resource so a Laravel app can use
 * the SDK without injecting VegoClient:
 *
 *   use Vego;
 *   Vego::auth()->login(...);
 *   Vego::devices()->list(['vendor' => 'tbit']);
 *   Vego::admin()->apiKeys()->create('mobile-app', ['events:read']);
 *
 * @method static AuthResource        auth()
 * @method static DevicesResource     devices()
 * @method static CommandsResource    commands()
 * @method static EventsResource      events()
 * @method static VendorsResource     vendors()
 * @method static HealthResource      health()
 * @method static OtaResource         ota()
 * @method static OtaCampaigns        otaCampaigns()
 * @method static SimulatorsResource  simulators()
 * @method static StatusResource      status()
 * @method static AdminResource       admin()
 * @method static Audit               audit()
 * @method static Geofences           geofences()
 * @method static Maintenance         maintenance()
 * @method static Me                  me()
 * @method static Notifications       notifications()
 * @method static Operators           operators()
 * @method static Products            products()
 * @method static Reports             reports()
 * @method static Tenants             tenants()
 * @method static ?string             token()
 * @method static void                setToken(?string $t)
 * @method static mixed               request(string $method, string $path, array $opts = [])
 */
final class Vego extends Facade
{
    protected static function getFacadeAccessor(): string
    {
        return 'vego.iot';
    }
}
