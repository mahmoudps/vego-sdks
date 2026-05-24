<?php

declare(strict_types=1);

namespace Vego\Iot\Resources;

use Vego\Iot\VegoClient;

/**
 * `/maintenance/*` — operator-owned maintenance ledger (RFC §13.2).
 */
final class Maintenance
{
    public function __construct(private readonly VegoClient $client) {}

    /**
     * GET /api/v1/maintenance — list every task.
     *
     * @return list<array<string,mixed>>
     */
    public function list(): array
    {
        /** @var array{data:list<array<string,mixed>>} $res */
        $res = $this->client->request('GET', '/api/v1/maintenance');
        return $res['data'] ?? [];
    }

    /**
     * POST /api/v1/maintenance — open a new task.
     *
     * @param array{device_id:string,reason:string,scheduled_for?:?string} $body
     * @return array<string,mixed>
     */
    public function create(array $body): array
    {
        /** @var array<string,mixed> $row */
        $row = $this->client->request('POST', '/api/v1/maintenance', [
            'body' => $body,
        ]);
        return $row;
    }

    /**
     * PATCH /api/v1/maintenance/{id} — partial update.
     *
     * @param array<string,mixed> $patch {status?, reason?, scheduled_for?, notes?}
     * @return array<string,mixed>
     */
    public function update(string $id, array $patch): array
    {
        /** @var array<string,mixed> $row */
        $row = $this->client->request(
            'PATCH',
            '/api/v1/maintenance/' . rawurlencode($id),
            ['body' => $patch],
        );
        return $row;
    }

    /**
     * POST /api/v1/maintenance/{id}/close — terminal transition; idempotent.
     *
     * @return array<string,mixed>
     */
    public function close(string $id): array
    {
        /** @var array<string,mixed> $row */
        $row = $this->client->request(
            'POST',
            '/api/v1/maintenance/' . rawurlencode($id) . '/close',
        );
        return $row;
    }
}
