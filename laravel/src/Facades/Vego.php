<?php

declare(strict_types=1);

namespace Vego\Iot\Laravel\Facades;

use Illuminate\Support\Facades\Facade;
use Vego\Iot\Resources\AdminResource;
use Vego\Iot\Resources\AuthResource;
use Vego\Iot\Resources\CommandsResource;
use Vego\Iot\Resources\DevicesResource;
use Vego\Iot\Resources\EventsResource;
use Vego\Iot\Resources\HealthResource;
use Vego\Iot\Resources\OtaResource;
use Vego\Iot\Resources\SimulatorsResource;
use Vego\Iot\Resources\StatusResource;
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
 * @method static SimulatorsResource  simulators()
 * @method static StatusResource      status()
 * @method static AdminResource       admin()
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
