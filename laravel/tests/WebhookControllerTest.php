<?php

declare(strict_types=1);

namespace Vego\Iot\Laravel\Tests;

use Illuminate\Support\Facades\Event;
use Orchestra\Testbench\TestCase;
use Vego\Iot\Laravel\Events\DeviceEvent;
use Vego\Iot\Laravel\Events\VegoIotEvent;
use Vego\Iot\Laravel\VegoIotServiceProvider;

/**
 * End-to-end exercise of the webhook receiver via Laravel's HTTP test
 * helpers — POSTs against the registered route, asserts on the response
 * status and the events fired into the dispatcher.
 */
final class WebhookControllerTest extends TestCase
{
    private const SECRET = 'top-secret-shared-with-engine';

    /**
     * @return array<class-string>
     */
    protected function getPackageProviders($app): array
    {
        return [VegoIotServiceProvider::class];
    }

    protected function defineEnvironment($app): void
    {
        $app['config']->set('vego-iot.base_url', 'https://example.invalid');
        $app['config']->set('vego-iot.webhook.path', '/vego/webhook');
        $app['config']->set('vego-iot.webhook.secret', self::SECRET);
        $app['config']->set('vego-iot.webhook.tolerance', 300);
        // Broadcasting off so the test does not need a configured driver.
        $app['config']->set('vego-iot.broadcast.enabled', false);
    }

    public function test_valid_signature_dispatches_event_and_returns_204(): void
    {
        Event::fake([VegoIotEvent::class, DeviceEvent::class]);

        $payload = ['kind' => 'device.online', 'device_id' => 'dev-1', 'at' => '2026-05-12T00:00:00Z'];
        $body = json_encode($payload, JSON_THROW_ON_ERROR);
        $header = $this->sign($body);

        $response = $this->call('POST', '/vego/webhook', [], [], [], [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_X_VEGO_SIGNATURE' => $header,
        ], $body);

        $response->assertNoContent();

        Event::assertDispatched(VegoIotEvent::class, function (VegoIotEvent $e) use ($payload) {
            return $e->kind === 'device.online' && $e->payload === $payload;
        });
        Event::assertDispatched(DeviceEvent::class, function (DeviceEvent $e) {
            return $e->deviceId() === 'dev-1';
        });
    }

    public function test_non_device_kind_skips_device_event(): void
    {
        Event::fake([VegoIotEvent::class, DeviceEvent::class]);

        $payload = ['kind' => 'alarm.triggered', 'alarm_id' => 'a1'];
        $body = json_encode($payload, JSON_THROW_ON_ERROR);

        $this->call('POST', '/vego/webhook', [], [], [], [
                'CONTENT_TYPE' => 'application/json',
                'HTTP_X_VEGO_SIGNATURE' => $this->sign($body),
            ], $body)
            ->assertNoContent();

        Event::assertDispatched(VegoIotEvent::class);
        Event::assertNotDispatched(DeviceEvent::class);
    }

    public function test_device_twin_reported_patch_dispatches_device_event(): void
    {
        Event::fake([VegoIotEvent::class, DeviceEvent::class]);

        $payload = [
            'kind' => 'device_twin.reported.patch',
            'device_id' => 'dev-1',
            'device_twin' => [
                'reported' => [
                    'headlight' => [
                        'value' => 'on',
                        'source' => ['kind' => 'user_behavior', 'time' => '2026-05-13T10:00:00Z'],
                    ],
                ],
            ],
            'patch' => ['headlight' => ['value' => 'on']],
        ];
        $body = json_encode($payload, JSON_THROW_ON_ERROR);

        $this->call('POST', '/vego/webhook', [], [], [], [
                'CONTENT_TYPE' => 'application/json',
                'HTTP_X_VEGO_SIGNATURE' => $this->sign($body),
            ], $body)
            ->assertNoContent();

        Event::assertDispatched(DeviceEvent::class, function (DeviceEvent $e) {
            return $e->deviceId() === 'dev-1'
                && $e->deviceTwin()['reported']['headlight']['value'] === 'on';
        });
    }

    public function test_bad_signature_returns_401_and_no_event(): void
    {
        Event::fake([VegoIotEvent::class]);

        $body = json_encode(['kind' => 'device.online']);
        $bad = 't=' . time() . ', v1=' . str_repeat('0', 64);

        $this->call('POST', '/vego/webhook', [], [], [], [
                'CONTENT_TYPE' => 'application/json',
                'HTTP_X_VEGO_SIGNATURE' => $bad,
            ], $body)
            ->assertStatus(401);

        Event::assertNotDispatched(VegoIotEvent::class);
    }

    public function test_missing_header_returns_401(): void
    {
        $this->call('POST', '/vego/webhook', [], [], [], [
                'CONTENT_TYPE' => 'application/json',
            ], '{"kind":"x"}')
            ->assertStatus(401);
    }

    public function test_malformed_body_after_valid_signature_returns_400(): void
    {
        $body = 'not-json';
        $this->call('POST', '/vego/webhook', [], [], [], [
                'CONTENT_TYPE' => 'application/json',
                'HTTP_X_VEGO_SIGNATURE' => $this->sign($body),
            ], $body)
            ->assertStatus(400);
    }

    public function test_empty_body_returns_400(): void
    {
        // Body must be empty AND signature must verify over the same empty
        // body, otherwise the middleware rejects first.
        $this->call('POST', '/vego/webhook', [], [], [], [
                'CONTENT_TYPE' => 'application/json',
                'HTTP_X_VEGO_SIGNATURE' => $this->sign(''),
            ], '')
            ->assertStatus(400);
    }

    private function sign(string $body, ?int $ts = null): string
    {
        $ts ??= time();
        $mac = hash_hmac('sha256', $ts . '.' . $body, self::SECRET);
        return 't=' . $ts . ', v1=' . $mac;
    }
}
