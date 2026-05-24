<?php

declare(strict_types=1);

namespace Vego\Iot\Laravel;

use Illuminate\Contracts\Foundation\Application;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\ServiceProvider;
use Vego\Iot\Laravel\Console\ApiKeyCommand;
use Vego\Iot\Laravel\Console\Commands\VegoIotPing;
use Vego\Iot\Laravel\Console\DispatchCommand;
use Vego\Iot\Laravel\Console\ListenCommand;
use Vego\Iot\Laravel\Console\StatusCommand;
use Vego\Iot\Laravel\Http\Controllers\VegoWebhookController;
use Vego\Iot\Laravel\Http\Middleware\VerifyVegoSignature;
use Vego\Iot\VegoClient;

/**
 * Service provider for the Vego IoT Laravel package.
 *
 *   - publishes config/vego-iot.php (tag: vego-iot-config)
 *   - binds VegoClient as a singleton in the container so DI works
 *     transparently:    public function __construct(VegoClient $vego) {…}
 *   - registers the inbound webhook route at `config('vego-iot.webhook.path')`
 *     guarded by VerifyVegoSignature middleware; the controller dispatches
 *     parsed webhooks as Laravel events (VegoIotEvent / DeviceEvent)
 *   - registers Artisan commands: vego:dispatch, vego:listen, vego:api-key,
 *     vego:status, vego-iot:ping
 *
 * Auto-discovery is wired via composer.json's
 * `extra.laravel.providers` entry — host apps don't need to edit
 * config/app.php.
 */
final class VegoIotServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        $this->mergeConfigFrom(__DIR__ . '/../config/vego-iot.php', 'vego-iot');

        $this->app->singleton(VegoClient::class, function (Application $app) {
            $cfg = $app['config']->get('vego-iot');
            // Prefer api_key over token when both are set so deployments
            // that flip between JWT and API-key auth don't double-bind.
            $opts = [
                'base_url' => $cfg['base_url'],
                'timeout'  => (float) ($cfg['timeout'] ?? 15.0),
            ];
            if (!empty($cfg['api_key'])) {
                $opts['api_key'] = $cfg['api_key'];
            } elseif (!empty($cfg['token'])) {
                $opts['token'] = $cfg['token'];
            }
            return new VegoClient($opts);
        });

        // Alias for the facade.
        $this->app->alias(VegoClient::class, 'vego.iot');
    }

    public function boot(): void
    {
        if ($this->app->runningInConsole()) {
            $this->publishes([
                __DIR__ . '/../config/vego-iot.php' => config_path('vego-iot.php'),
            ], 'vego-iot-config');

            $this->commands([
                ListenCommand::class,
                DispatchCommand::class,
                ApiKeyCommand::class,
                StatusCommand::class,
                VegoIotPing::class,
            ]);
        }

        $this->registerWebhookRoute();
    }

    /**
     * Register the inbound webhook receiver. Skipped when:
     *   - the host already loaded its own routes that shadow this one
     *     (Laravel will warn; we leave the override in their hands)
     *   - `vego-iot.webhook.path` is null / empty (opt-out)
     */
    private function registerWebhookRoute(): void
    {
        $path = config('vego-iot.webhook.path');
        if (!is_string($path) || $path === '') {
            return;
        }
        $extra = (array) config('vego-iot.webhook.middleware', ['api']);
        // The signature verifier is always first — anything else (rate
        // limiting, logging) layers on top.
        $middleware = array_merge([VerifyVegoSignature::class], $extra);

        Route::post($path, [VegoWebhookController::class, 'handle'])
            ->middleware($middleware)
            ->name('vego-iot.webhook');
    }
}
