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

    public function testCommandsUsePreferTransportAndExposeMatrixHelper(): void
    {
        $mock = new MockHandler([
            new Response(200, ['Content-Type' => 'application/json'], '{"status":"queued","code":202}'),
            new Response(200, ['Content-Type' => 'application/json'], json_encode([
                'data' => [[
                    'name' => 'unlock',
                    'capability' => 'unlock',
                    'support' => 'supported',
                    'transports' => ['mqtt'],
                    'ack_policy' => 'requires_ack',
                    'payload_constraints' => [],
                    'dangerous' => false,
                    'product_slug' => 'tbit-v103-scooter',
                    'adapter_name' => 'tbit.v103_scooter.mqtt',
                ]],
                'meta' => ['include_blocked' => false, 'total' => 1],
            ], JSON_THROW_ON_ERROR)),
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

        $client->commands()->dispatch('device-1', ['name' => 'unlock'], 'mqtt');
        $body = json_decode((string) $history[0]['request']->getBody(), true, flags: JSON_THROW_ON_ERROR);
        $this->assertSame('mqtt', $body['prefer_transport']);
        $this->assertArrayNotHasKey('transport', $body);

        $matrix = $client->commands()->matrix(adapterName: 'tbit.v103_scooter.mqtt');
        $this->assertStringContainsString('adapter_name=tbit.v103_scooter.mqtt', $history[1]['request']->getUri()->getQuery());
        $this->assertTrue($client->commands()->supportsCommand($matrix['data'], 'unlock'));
        $this->assertFalse($client->commands()->supportsCommand($matrix['data'], 'set_led'));
    }

    public function testCommandHelpersDispatchCanonicalNamesUnchanged(): void
    {
        /** @var list<array{0:callable(CommandsResource):array<string,mixed>,1:array<string,mixed>}> $cases */
        $cases = [
            [fn (CommandsResource $commands): array => $commands->unlock('device-1', userId: 42), ['name' => 'unlock', 'user_id' => 42]],
            [fn (CommandsResource $commands): array => $commands->lock('device-1'), ['name' => 'lock']],
            [fn (CommandsResource $commands): array => $commands->unlockExternal('device-1', 'helmet'), ['name' => 'unlock_external', 'target' => 'helmet']],
            [fn (CommandsResource $commands): array => $commands->lockExternal('device-1', 'battery'), ['name' => 'lock_external', 'target' => 'battery']],
            [fn (CommandsResource $commands): array => $commands->queryExternalState('device-1', 'oc33_cable'), ['name' => 'query_external_state', 'target' => 'oc33_cable']],
            [fn (CommandsResource $commands): array => $commands->locate('device-1'), ['name' => 'locate']],
            [fn (CommandsResource $commands): array => $commands->wifiLocate('device-1', scanSeconds: 5), ['name' => 'wifi_locate', 'scan_seconds' => 5]],
            [fn (CommandsResource $commands): array => $commands->setTracking('device-1', unlockIntervalSec: 30), ['name' => 'set_tracking', 'unlock_interval_sec' => 30]],
            [fn (CommandsResource $commands): array => $commands->ring('device-1', times: 2), ['name' => 'ring', 'times' => 2]],
            [fn (CommandsResource $commands): array => $commands->getStatus('device-1'), ['name' => 'get_status']],
            [fn (CommandsResource $commands): array => $commands->getFirmware('device-1', 'cable_lock'), ['name' => 'get_firmware', 'target' => 'cable_lock']],
            [fn (CommandsResource $commands): array => $commands->getIccid('device-1'), ['name' => 'get_iccid']],
            [fn (CommandsResource $commands): array => $commands->getBleMac('device-1'), ['name' => 'get_ble_mac']],
            [fn (CommandsResource $commands): array => $commands->setBleKey('device-1', 'ABCDEFGH'), ['name' => 'set_ble_key', 'key' => 'ABCDEFGH']],
            [fn (CommandsResource $commands): array => $commands->setBleName('device-1', 'VEGO'), ['name' => 'set_ble_name', 'ble_name' => 'VEGO']],
            [fn (CommandsResource $commands): array => $commands->setAudio('device-1', volume: 11), ['name' => 'set_audio', 'volume' => 11]],
            [fn (CommandsResource $commands): array => $commands->setHeartbeat('device-1', 120), ['name' => 'set_heartbeat', 'interval_sec' => 120]],
            [fn (CommandsResource $commands): array => $commands->setNetwork('device-1', 'iot.vego.sa', 1883), ['name' => 'set_network', 'server_addr' => 'iot.vego.sa', 'server_port' => 1883]],
            [fn (CommandsResource $commands): array => $commands->setGlobal('device-1', ['movement_sensitivity' => 3]), ['name' => 'set_global', 'movement_sensitivity' => 3]],
            [fn (CommandsResource $commands): array => $commands->setEcu('device-1', ['speed_mode' => 2]), ['name' => 'set_ecu', 'speed_mode' => 2]],
            [fn (CommandsResource $commands): array => $commands->setLed('device-1', headLight: 'on'), ['name' => 'set_led', 'head_light' => 'on', 'rear_light' => 'off']],
            [fn (CommandsResource $commands): array => $commands->setRfid('device-1', 'add_by_id', cardId: 'A1B2C3D4'), ['name' => 'set_rfid', 'operation' => 'add_by_id', 'card_id' => 'A1B2C3D4']],
            [fn (CommandsResource $commands): array => $commands->powerOff('device-1'), ['name' => 'power_off']],
            [fn (CommandsResource $commands): array => $commands->reboot('device-1'), ['name' => 'reboot']],
            [fn (CommandsResource $commands): array => $commands->transparent('device-1', '01', '1000'), ['name' => 'transparent', 'dst_id' => '01', 'index' => '1000']],
            [fn (CommandsResource $commands): array => $commands->iotCfgReset('device-1'), ['name' => 'iot_cfg_reset']],
            [fn (CommandsResource $commands): array => $commands->moveVehicle('device-1', false), ['name' => 'move_vehicle', 'enable' => false]],
            [fn (CommandsResource $commands): array => $commands->beaconValidate('device-1', 'valid'), ['name' => 'beacon_validate', 'result' => 'valid']],
            [fn (CommandsResource $commands): array => $commands->queryBeacons('device-1'), ['name' => 'query_beacons']],
            [fn (CommandsResource $commands): array => $commands->otaStart('device-1', '0190e000-0000-7000-8000-000000000002'), ['name' => 'ota_start', 'firmware_image_id' => '0190e000-0000-7000-8000-000000000002']],
            [fn (CommandsResource $commands): array => $commands->otaStop('device-1'), ['name' => 'ota_stop']],
            [fn (CommandsResource $commands): array => $commands->rfidAdminCard('device-1', 'query'), ['name' => 'rfid_admin_card', 'operation' => 'query']],
            [fn (CommandsResource $commands): array => $commands->voicePrompt('device-1', 'welcome'), ['name' => 'voice_prompt', 'voice_id' => 'welcome']],
            [fn (CommandsResource $commands): array => $commands->queryParam('device-1', ['SOFTVERSION']), ['name' => 'query_param', 'parameters' => ['SOFTVERSION']]],
            [fn (CommandsResource $commands): array => $commands->setParam('device-1', ['POSITIONT' => '60']), ['name' => 'set_param', 'values' => ['POSITIONT' => '60']]],
            [fn (CommandsResource $commands): array => $commands->geofenceAcc('device-1', true), ['name' => 'geofence_acc', 'enable' => true]],
            [fn (CommandsResource $commands): array => $commands->batterySwap('device-1', 'unlock'), ['name' => 'battery_swap', 'operation' => 'unlock']],
            [fn (CommandsResource $commands): array => $commands->pauseRide('device-1'), ['name' => 'pause_ride']],
            [fn (CommandsResource $commands): array => $commands->resumeRide('device-1'), ['name' => 'resume_ride']],
            [fn (CommandsResource $commands): array => $commands->forceUnlock('device-1', 'qa verification'), ['name' => 'force_unlock', 'reason' => 'qa verification']],
            [fn (CommandsResource $commands): array => $commands->armAntitheft('device-1'), ['name' => 'arm_antitheft']],
            [fn (CommandsResource $commands): array => $commands->fusionLocate('device-1'), ['name' => 'fusion_locate']],
        ];

        $mock = new MockHandler(array_fill(
            0,
            count($cases),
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

        foreach ($cases as [$call]) {
            $call($client->commands());
        }

        foreach ($cases as $idx => [, $command]) {
            $body = json_decode((string) $history[$idx]['request']->getBody(), true, flags: JSON_THROW_ON_ERROR);
            $this->assertSame('device-1', $body['device_id']);
            foreach ($command as $key => $value) {
                $this->assertSame($value, $body['command'][$key]);
            }
            $this->assertArrayHasKey('idempotency_key', $body['command']);
        }

        $matrixPath = dirname(__DIR__, 2) . DIRECTORY_SEPARATOR . 'contract-tests' . DIRECTORY_SEPARATOR . 'command-matrix.json';
        $matrix = json_decode((string) file_get_contents($matrixPath), true, flags: JSON_THROW_ON_ERROR);
        $covered = array_map(static fn (array $case): string => $case[1]['name'], $cases);
        $supported = $matrix['hardware_supported_commands'];
        sort($covered);
        sort($supported);
        $this->assertSame($supported, $covered);
    }
}
