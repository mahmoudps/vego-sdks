<?php

declare(strict_types=1);

namespace Vego\Iot\Resources;

use Vego\Iot\VegoClient;

final class VendorsResource
{
    public function __construct(private readonly VegoClient $client) {}

    /** @return list<array<string,mixed>> */
    public function list(): array
    {
        /** @var list<array<string,mixed>> $v */
        $v = $this->client->request('GET', '/api/v1/vendors');
        return $v;
    }

    /**
     * Vendor-specific vocabulary (voice IDs, parameter names, alarms…)
     * used to render typed pickers in UIs.
     *
     * @return array{voices?:list<array<string,mixed>>, parameters?:list<array<string,mixed>>, remote_control?:list<array<string,mixed>>, alarms?:list<array<string,mixed>>, auto_events?:list<array<string,mixed>>}
     */
    public function catalog(string $name): array
    {
        /** @var array<string,list<array<string,mixed>>> $cat */
        $cat = $this->client->request('GET', '/api/v1/vendors/' . rawurlencode($name) . '/catalog');
        return $cat;
    }
}
