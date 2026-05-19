<?php

declare(strict_types=1);

namespace Vego\Iot\Tests;

use GuzzleHttp\Client as GuzzleClient;
use GuzzleHttp\Handler\MockHandler;
use GuzzleHttp\HandlerStack;
use GuzzleHttp\Middleware;
use GuzzleHttp\Psr7\Response;
use PHPUnit\Framework\TestCase;
use Vego\Iot\Resources\AdminResource;
use Vego\Iot\Resources\Audit;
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
use Vego\Iot\VegoClient;

final class VegoClientResourcesTest extends TestCase
{
    public function testClientExposesEveryResourceWrapper(): void
    {
        $client = new VegoClient([
            'base_url' => 'https://example.invalid',
            'api_key' => 'vego_iot_test',
        ]);

        $this->assertInstanceOf(AdminResource::class, $client->admin());
        $this->assertInstanceOf(Audit::class, $client->audit());
        $this->assertInstanceOf(CommandsResource::class, $client->commands());
        $this->assertInstanceOf(DevicesResource::class, $client->devices());
        $this->assertInstanceOf(EventsResource::class, $client->events());
        $this->assertInstanceOf(Geofences::class, $client->geofences());
        $this->assertInstanceOf(HealthResource::class, $client->health());
        $this->assertInstanceOf(Maintenance::class, $client->maintenance());
        $this->assertInstanceOf(Me::class, $client->me());
        $this->assertInstanceOf(Notifications::class, $client->notifications());
        $this->assertInstanceOf(Operators::class, $client->operators());
        $this->assertInstanceOf(OtaCampaigns::class, $client->otaCampaigns());
        $this->assertInstanceOf(OtaResource::class, $client->ota());
        $this->assertInstanceOf(Products::class, $client->products());
        $this->assertInstanceOf(Reports::class, $client->reports());
        $this->assertInstanceOf(SimulatorsResource::class, $client->simulators());
        $this->assertInstanceOf(StatusResource::class, $client->status());
        $this->assertInstanceOf(Tenants::class, $client->tenants());
        $this->assertInstanceOf(VendorsResource::class, $client->vendors());
    }

    public function testGeofencesCoverStatusSimulationAndEtagHeaders(): void
    {
        $mock = new MockHandler([
            new Response(200, ['Content-Type' => 'application/json'], '{"data":[{"id":"g1"}]}'),
            new Response(200, ['Content-Type' => 'application/json'], '{"id":"g1"}'),
            new Response(200, ['Content-Type' => 'application/json'], '[]'),
            new Response(200, ['Content-Type' => 'application/json'], '[]'),
            new Response(200, ['Content-Type' => 'application/json'], '{"inside":true,"matched_rules":[]}'),
            new Response(200, ['Content-Type' => 'application/json'], '{"id":"g1"}'),
            new Response(200, ['Content-Type' => 'application/json'], '{"status":"deleted"}'),
        ]);
        $history = [];
        $stack = HandlerStack::create($mock);
        $stack->push(Middleware::history($history));

        $client = new VegoClient([
            'base_url' => 'https://example.invalid',
            'api_key' => 'vego_iot_test',
            'http' => new GuzzleClient([
                'base_uri' => 'https://example.invalid',
                'handler' => $stack,
                'http_errors' => false,
            ]),
        ]);

        $geofences = $client->geofences();
        $this->assertSame([['id' => 'g1']], $geofences->list());
        $geofences->get('g1');
        $geofences->status();
        $geofences->statusFor('g1');
        $geofences->simulate('g1', ['lat' => 24.7, 'lng' => 46.6]);
        $geofences->update('g1', ['name' => 'zone', 'polygon' => []], '"abc"');
        $geofences->delete('g1', '"abc"');

        $this->assertSame('/api/v1/geofences/g1/status', $history[3]['request']->getUri()->getPath());
        $this->assertSame('/api/v1/geofences/g1/simulate', $history[4]['request']->getUri()->getPath());
        $this->assertSame('"abc"', $history[5]['request']->getHeaderLine('If-Match'));
        $this->assertSame('"abc"', $history[6]['request']->getHeaderLine('If-Match'));
    }

    public function testDevicesExposeDeviceTwinSnapshot(): void
    {
        $mock = new MockHandler([
            new Response(200, ['Content-Type' => 'application/json'], json_encode([
                [
                    'id' => 'device-1',
                    'imei' => '862499071460100',
                    'device_twin' => [
                        'reported' => [
                            'headlight' => [
                                'value' => 'on',
                                'source' => [
                                    'kind' => 'user_behavior',
                                    'time' => '2026-05-13T10:00:00Z',
                                ],
                            ],
                        ],
                    ],
                ],
            ], JSON_THROW_ON_ERROR)),
        ]);
        $client = new VegoClient([
            'base_url' => 'https://example.invalid',
            'api_key' => 'vego_iot_test',
            'http' => new GuzzleClient([
                'base_uri' => 'https://example.invalid',
                'handler' => HandlerStack::create($mock),
                'http_errors' => false,
            ]),
        ]);

        $devices = $client->devices()->list();

        $this->assertSame('on', $devices[0]['device_twin']['reported']['headlight']['value']);
    }

    public function testDevicesSupportFleetFiltersSummaryAndCreate(): void
    {
        $mock = new MockHandler([
            new Response(200, ['Content-Type' => 'application/json'], '[]'),
            new Response(200, ['Content-Type' => 'application/json'], '{"total":1,"online":0}'),
            new Response(201, ['Content-Type' => 'application/json'], '{"id":"device-1","imei":"8679"}'),
        ]);
        $history = [];
        $stack = HandlerStack::create($mock);
        $stack->push(Middleware::history($history));
        $client = new VegoClient([
            'base_url' => 'https://example.invalid',
            'api_key' => 'vego_iot_test',
            'http' => new GuzzleClient([
                'base_uri' => 'https://example.invalid',
                'handler' => $stack,
                'http_errors' => false,
            ]),
        ]);

        $client->devices()->list(['q' => 'scooter', 'status' => 'online', 'cursor' => '25', 'limit' => 10]);
        $summary = $client->devices()->summary();
        $created = $client->devices()->create(['imei' => '8679', 'vendor' => 'omni']);

        $this->assertStringContainsString('q=scooter', $history[0]['request']->getUri()->getQuery());
        $this->assertStringContainsString('status=online', $history[0]['request']->getUri()->getQuery());
        $this->assertSame(1, $summary['total']);
        $this->assertSame('8679', $created['imei']);
        $this->assertSame('/api/v1/devices/summary', $history[1]['request']->getUri()->getPath());
        $this->assertSame('/api/v1/devices', $history[2]['request']->getUri()->getPath());
    }

    public function testDevicesPatchTwinDesiredSendsIfMatch(): void
    {
        $mock = new MockHandler([
            new Response(200, ['Content-Type' => 'application/json'], '{"reported":{},"desired":{"headlight":"on"},"delta":{}}'),
        ]);
        $history = [];
        $stack = HandlerStack::create($mock);
        $stack->push(Middleware::history($history));
        $client = new VegoClient([
            'base_url' => 'https://example.invalid',
            'api_key' => 'vego_iot_test',
            'http' => new GuzzleClient([
                'base_uri' => 'https://example.invalid',
                'handler' => $stack,
                'http_errors' => false,
            ]),
        ]);

        $twin = $client->devices()->patchTwinDesired('device-1', ['headlight' => 'on'], '"abc"');

        $this->assertSame('on', $twin['desired']['headlight']);
        $this->assertSame('/api/v1/devices/device-1/twin/desired', $history[0]['request']->getUri()->getPath());
        $this->assertSame('"abc"', $history[0]['request']->getHeaderLine('If-Match'));
        $this->assertSame(
            ['patch' => ['headlight' => 'on']],
            json_decode((string) $history[0]['request']->getBody(), true, flags: JSON_THROW_ON_ERROR)
        );
    }

    public function testCommandsSetLedDispatchesM131LightCommand(): void
    {
        $mock = new MockHandler([
            new Response(200, ['Content-Type' => 'application/json'], '{"status":"queued","code":202}'),
        ]);
        $history = [];
        $stack = HandlerStack::create($mock);
        $stack->push(Middleware::history($history));
        $client = new VegoClient([
            'base_url' => 'https://example.invalid',
            'api_key' => 'vego_iot_test',
            'http' => new GuzzleClient([
                'base_uri' => 'https://example.invalid',
                'handler' => $stack,
                'http_errors' => false,
            ]),
        ]);

        $ack = $client->commands()->setLed('device-1', headLight: 'on');

        $this->assertSame('queued', $ack['status']);
        $this->assertSame('/api/v1/commands', $history[0]['request']->getUri()->getPath());
        $body = json_decode((string) $history[0]['request']->getBody(), true, flags: JSON_THROW_ON_ERROR);
        $this->assertSame('device-1', $body['device_id']);
        $this->assertSame('set_led', $body['command']['name']);
        $this->assertSame('on', $body['command']['head_light']);
        $this->assertSame('off', $body['command']['rear_light']);
        $this->assertArrayHasKey('idempotency_key', $body['command']);
    }

    public function testCommandHelpersDispatchCanonicalNamesUnchanged(): void
    {
        $mock = new MockHandler(array_fill(
            0,
            5,
            new Response(200, ['Content-Type' => 'application/json'], '{"status":"queued","code":202}')
        ));
        $history = [];
        $stack = HandlerStack::create($mock);
        $stack->push(Middleware::history($history));
        $client = new VegoClient([
            'base_url' => 'https://example.invalid',
            'api_key' => 'vego_iot_test',
            'http' => new GuzzleClient([
                'base_uri' => 'https://example.invalid',
                'handler' => $stack,
                'http_errors' => false,
            ]),
        ]);

        $client->commands()->unlock('device-1', userId: 42);
        $client->commands()->lock('device-1');
        $client->commands()->unlockExternal('device-1', 'helmet');
        $client->commands()->lockExternal('device-1', 'battery');
        $client->commands()->batterySwap('device-1', 'unlock');

        $expected = [
            ['name' => 'unlock', 'user_id' => 42],
            ['name' => 'lock'],
            ['name' => 'unlock_external', 'target' => 'helmet'],
            ['name' => 'lock_external', 'target' => 'battery'],
            ['name' => 'battery_swap', 'operation' => 'unlock'],
        ];

        foreach ($expected as $idx => $command) {
            $body = json_decode((string) $history[$idx]['request']->getBody(), true, flags: JSON_THROW_ON_ERROR);
            $this->assertSame('device-1', $body['device_id']);
            foreach ($command as $key => $value) {
                $this->assertSame($value, $body['command'][$key]);
            }
            $this->assertArrayHasKey('idempotency_key', $body['command']);
        }
    }
}
