<?php

declare(strict_types=1);

namespace Vego\Iot\Resources;

use Vego\Iot\VegoClient;

final class DevicesResource
{
    public function __construct(private readonly VegoClient $client) {}

    /**
     * @param array<string,mixed> $query {vendor?, device_kind?, imei?, offset?, limit?}
     * @return list<array<string,mixed>>
     */
    public function list(array $query = []): array
    {
        /** @var list<array<string,mixed>> $devices */
        $devices = $this->client->request('GET', '/api/v1/devices', ['query' => $query]);
        return $devices;
    }

    /** @return array<string,mixed> */
    public function get(string $id): array
    {
        /** @var array<string,mixed> $d */
        $d = $this->client->request('GET', '/api/v1/devices/' . rawurlencode($id));
        return $d;
    }

    /**
     * Whitelisted patch — server-side rejects unknown keys. Allowed:
     * ``label``, ``target_mode``, ``tags`` (free-form JSON), ``note``.
     *
     * @param array<string,mixed> $patch
     * @return array<string,mixed>
     */
    public function update(string $id, array $patch): array
    {
        /** @var array<string,mixed> $d */
        $d = $this->client->request('PATCH', '/api/v1/devices/' . rawurlencode($id), ['body' => $patch]);
        return $d;
    }

    /** Soft-delete the device (preserves event history). Admin scope only. */
    public function delete(string $id): void
    {
        $this->client->request('DELETE', '/api/v1/devices/' . rawurlencode($id));
    }

    /**
     * Recent transport sessions for the device (TCP / MQTT / BLE handshakes).
     *
     * @return list<array<string,mixed>>
     */
    public function sessions(string $id): array
    {
        /** @var list<array<string,mixed>> $rows */
        $rows = $this->client->request('GET', '/api/v1/devices/' . rawurlencode($id) . '/sessions');
        return $rows;
    }
}
