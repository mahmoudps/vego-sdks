<?php

declare(strict_types=1);

namespace Vego\Iot\Resources;

use Vego\Iot\VegoClient;

/**
 * `/geofences/*` — operator-managed fence catalogue (RFC §13.2).
 *
 * `polygon` is a GeoJSON Polygon or MultiPolygon — verbatim payload.
 */
final class Geofences
{
    public function __construct(private readonly VegoClient $client) {}

    /**
     * GET /api/v1/geofences — list every fence on the tenant.
     *
     * @return list<array<string,mixed>>
     */
    public function list(): array
    {
        /** @var array{data:list<array<string,mixed>>} $res */
        $res = $this->client->request('GET', '/api/v1/geofences');
        return $res['data'] ?? [];
    }

    /**
     * GET /api/v1/geofences/{id} — one saved geofence.
     *
     * @return array<string,mixed>
     */
    public function get(string $id): array
    {
        /** @var array<string,mixed> $row */
        $row = $this->client->request('GET', '/api/v1/geofences/' . rawurlencode($id));
        return $row;
    }

    /**
     * GET /api/v1/geofences/status — live device/zone state.
     *
     * @return list<array<string,mixed>>
     */
    public function status(): array
    {
        /** @var list<array<string,mixed>> $rows */
        $rows = $this->client->request('GET', '/api/v1/geofences/status');
        return $rows;
    }

    /**
     * GET /api/v1/geofences/{id}/status — current zone status for one geofence.
     *
     * @return list<array<string,mixed>>
     */
    public function statusFor(string $id): array
    {
        /** @var list<array<string,mixed>> $rows */
        $rows = $this->client->request('GET', '/api/v1/geofences/' . rawurlencode($id) . '/status');
        return $rows;
    }

    /**
     * POST /api/v1/geofences/{id}/simulate — dry-run a point or device
     * against saved rules without dispatching actions.
     *
     * @param array{device_id?:string|null,lat?:float|null,lng?:float|null,speed_kmh?:float|null,dwell_seconds?:float|null} $body
     * @return array<string,mixed>
     */
    public function simulate(string $id, array $body): array
    {
        /** @var array<string,mixed> $row */
        $row = $this->client->request(
            'POST',
            '/api/v1/geofences/' . rawurlencode($id) . '/simulate',
            ['body' => $body],
        );
        return $row;
    }

    /**
     * POST /api/v1/geofences — create a fence.
     *
     * @param array{name:string,polygon:array<string,mixed>,tags?:array<string,mixed>} $body
     * @return array<string,mixed>
     */
    public function create(array $body): array
    {
        /** @var array<string,mixed> $row */
        $row = $this->client->request('POST', '/api/v1/geofences', ['body' => $body]);
        return $row;
    }

    /**
     * PATCH /api/v1/geofences/{id} — full-shape update; engine treats
     * PATCH as a replace.
     *
     * @param array{name:string,polygon:array<string,mixed>,tags?:array<string,mixed>} $body
     * @return array<string,mixed>
     */
    public function update(string $id, array $body, ?string $ifMatch = null): array
    {
        $opts = ['body' => $body];
        if ($ifMatch !== null) {
            $opts['headers'] = ['If-Match' => $ifMatch];
        }
        /** @var array<string,mixed> $row */
        $row = $this->client->request(
            'PATCH',
            '/api/v1/geofences/' . rawurlencode($id),
            $opts,
        );
        return $row;
    }

    /**
     * DELETE /api/v1/geofences/{id} — hard delete.
     *
     * @return array<string,mixed>
     */
    public function delete(string $id, ?string $ifMatch = null): array
    {
        $opts = $ifMatch !== null ? ['headers' => ['If-Match' => $ifMatch]] : [];
        /** @var array<string,mixed>|null $row */
        $row = $this->client->request(
            'DELETE',
            '/api/v1/geofences/' . rawurlencode($id),
            $opts,
        );
        return $row ?? ['status' => 'deleted'];
    }
}
