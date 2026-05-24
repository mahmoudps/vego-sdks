<?php

declare(strict_types=1);

namespace Vego\Iot\Resources;

use Vego\Iot\VegoClient;

/**
 * `/me/*` — self-service operator surface (RFC §13.2).
 *
 * Authenticated but NOT admin-only: every operator owns their identity,
 * audit trail, data export and deletion.
 */
final class Me
{
    public function __construct(private readonly VegoClient $client) {}

    /**
     * GET /api/v1/me — echo claims + role badge.
     *
     * @return array<string,mixed>
     */
    public function get(): array
    {
        /** @var array<string,mixed> $row */
        $row = $this->client->request('GET', '/api/v1/me');
        return $row;
    }

    /**
     * GET /api/v1/me/audit — audit rows where `actor_id == me`.
     *
     * @param array{limit?:int} $params
     * @return array{data:list<array<string,mixed>>,meta:array<string,mixed>}
     */
    public function audit(array $params = []): array
    {
        /** @var array{data:list<array<string,mixed>>,meta:array<string,mixed>} $page */
        $page = $this->client->request('GET', '/api/v1/me/audit', [
            'query' => $params,
        ]);
        return $page;
    }

    /**
     * POST /api/v1/me/data-export — synchronous JSON dump capped at 10k
     * rows; check `truncated` + `async_tracker` for the async fallback.
     *
     * @return array{data:list<array<string,mixed>>,meta:array<string,mixed>,async_tracker:?string}
     */
    public function dataExport(): array
    {
        /** @var array{data:list<array<string,mixed>>,meta:array<string,mixed>,async_tracker:?string} $row */
        $row = $this->client->request('POST', '/api/v1/me/data-export');
        return $row;
    }

    /**
     * POST /api/v1/me/delete — schedule a 30-day soft-delete.
     *
     * @return array<string,mixed>
     */
    public function delete(?string $reason = null): array
    {
        $opts = $reason !== null ? ['body' => ['reason' => $reason]] : ['body' => new \stdClass()];
        /** @var array<string,mixed> $row */
        $row = $this->client->request('POST', '/api/v1/me/delete', $opts);
        return $row;
    }
}
