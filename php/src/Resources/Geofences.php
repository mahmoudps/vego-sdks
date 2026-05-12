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
    public function update(string $id, array $body): array
    {
        /** @var array<string,mixed> $row */
        $row = $this->client->request(
            'PATCH',
            '/api/v1/geofences/' . rawurlencode($id),
            ['body' => $body],
        );
        return $row;
    }

    /**
     * DELETE /api/v1/geofences/{id} — hard delete.
     *
     * @return array<string,mixed>
     */
    public function delete(string $id): array
    {
        /** @var array<string,mixed>|null $row */
        $row = $this->client->request('DELETE', '/api/v1/geofences/' . rawurlencode($id));
        return $row ?? ['status' => 'deleted'];
    }
}
