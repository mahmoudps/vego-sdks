<?php

declare(strict_types=1);

namespace Vego\Iot\Laravel\Tests;

use Orchestra\Testbench\TestCase;
use Vego\Iot\Laravel\Facades\Vego;
use Vego\Iot\Laravel\VegoIotServiceProvider;
use Vego\Iot\VegoClient;

/**
 * Exercises the public surface of the service provider:
 *   - the VegoClient binding is a singleton (same instance reused)
 *   - the facade resolves to that same singleton
 *   - the config file is registered with the publishable tag
 *   - the webhook route is wired up at the configured path
 */
final class ServiceProviderTest extends TestCase
{
    /**
     * @return array<class-string>
     */
    protected function getPackageProviders($app): array
    {
        return [VegoIotServiceProvider::class];
    }

    /**
     * @return array<string, class-string>
     */
    protected function getPackageAliases($app): array
    {
        return ['Vego' => Vego::class];
    }

    protected function defineEnvironment($app): void
    {
        $app['config']->set('vego-iot.base_url', 'https://example.invalid');
        $app['config']->set('vego-iot.token', 'jwt-fixture');
        $app['config']->set('vego-iot.webhook.path', '/vego/webhook');
        $app['config']->set('vego-iot.webhook.secret', 'shh');
    }

    public function test_vego_client_is_bound_as_singleton(): void
    {
        $a = $this->app->make(VegoClient::class);
        $b = $this->app->make(VegoClient::class);
        $this->assertSame($a, $b, 'VegoClient must be a singleton');
        $this->assertSame('https://example.invalid', $a->baseUrl);
    }

    public function test_facade_resolves_to_the_same_singleton(): void
    {
        $direct = $this->app->make(VegoClient::class);
        $viaFacade = $this->app->make('vego.iot');
        $this->assertSame($direct, $viaFacade);
        $this->assertSame($direct, Vego::getFacadeRoot());
    }

    public function test_config_publishable_under_tag(): void
    {
        $paths = \Illuminate\Support\ServiceProvider::pathsToPublish(
            VegoIotServiceProvider::class,
            'vego-iot-config',
        );
        $this->assertNotEmpty(
            $paths,
            'Expected vego-iot-config tag to be publishable',
        );
        // Source must be the package's own config file.
        $sources = array_keys($paths);
        $this->assertStringContainsString(
            'vego-iot.php',
            (string) $sources[0],
        );
    }

    public function test_webhook_route_is_registered(): void
    {
        $routes = $this->app['router']->getRoutes();
        $route = $routes->getByName('vego-iot.webhook');
        $this->assertNotNull($route, 'vego-iot.webhook route should be registered');
        $this->assertSame('vego/webhook', $route->uri());
        $this->assertContains('POST', $route->methods());
    }

    public function test_token_and_api_key_both_set_prefers_api_key(): void
    {
        // Re-bind with both set; client should pick up api_key.
        $this->app['config']->set('vego-iot.api_key', 'vego_iot_abc');
        // Force re-resolution by forgetting the existing singleton.
        $this->app->forgetInstance(VegoClient::class);
        $client = $this->app->make(VegoClient::class);
        $this->assertSame('vego_iot_abc', $client->token());
    }
}
