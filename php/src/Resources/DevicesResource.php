<?php

declare(strict_types=1);

namespace Vego\Iot\Resources;

use Vego\Iot\VegoClient;

final class DevicesResource
{
    public function __construct(private readonly VegoClient $client) {}

    /**
     * @param array<string,mixed> $query {q?, status?, vendor?, device_kind?, imei?, target_mode?, lifecycle?, tag?, sort?, cursor?, offset?, limit?}
     * @return list<array<string,mixed>> Each row includes engine-computed
     * freshness fields (`online`, `status`, `status_reason`,
     * `status_age_seconds`, `online_window_seconds`) plus `device_twin`, the
     * durable source-of-truth projection for current device state.
     */
    public function list(array $query = []): array
    {
        /** @var list<array<string,mixed>> $devices */
        $devices = $this->client->request('GET', '/api/v1/devices', ['query' => $query]);
        return $devices;
    }

    /** @return array<string,mixed> Fleet KPI roll-up for Cockpit-style surfaces. */
    public function summary(): array
    {
        /** @var array<string,mixed> $summary */
        $summary = $this->client->request('GET', '/api/v1/devices/summary');
        return $summary;
    }

    /**
     * Register an expected device row before first contact.
     *
     * @param array<string,mixed> $body
     * @return array<string,mixed>
     */
    public function create(array $body): array
    {
        /** @var array<string,mixed> $device */
        $device = $this->client->request('POST', '/api/v1/devices', ['body' => $body]);
        return $device;
    }

    /** @return array<string,mixed> Includes `device_twin` for seeding live UI. */
    public function get(string $id): array
    {
        /** @var array<string,mixed> $d */
        $d = $this->client->request('GET', '/api/v1/devices/' . rawurlencode($id));
        return $d;
    }

    /** @return array<string,mixed> Device Twin projection for one device. */
    public function twin(string $id): array
    {
        /** @var array<string,mixed> $twin */
        $twin = $this->client->request('GET', '/api/v1/devices/' . rawurlencode($id) . '/twin');
        return $twin;
    }

    /**
     * Patch desired Device Twin state. Requires the ETag from the latest
     * Device/Twin GET. Hardware is confirmed only after a
     * device_twin.reported.patch event arrives.
     *
     * @param array<string,mixed> $patch
     * @return array<string,mixed>
     */
    public function patchTwinDesired(string $id, array $patch, string $ifMatch): array
    {
        /** @var array<string,mixed> $twin */
        $twin = $this->client->request(
            'PATCH',
            '/api/v1/devices/' . rawurlencode($id) . '/twin/desired',
            ['body' => ['patch' => $patch], 'headers' => ['If-Match' => $ifMatch]]
        );
        return $twin;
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
