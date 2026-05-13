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
}
