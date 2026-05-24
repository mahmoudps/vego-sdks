<?php

declare(strict_types=1);

namespace Vego\Iot\Resources;

use Vego\Iot\VegoClient;

/**
 * `/audit` — admin audit log (RFC §13.2). Tenant-wide visibility.
 */
final class Audit
{
    public function __construct(private readonly VegoClient $client) {}

    /**
     * GET /api/v1/audit — admin audit rows, capped at 1000 (default 200).
     *
     * @param array{limit?:int} $params
     * @return array{data:list<array<string,mixed>>,meta:array<string,mixed>}
     */
    public function list(array $params = []): array
    {
        /** @var array{data:list<array<string,mixed>>,meta:array<string,mixed>} $row */
        $row = $this->client->request('GET', '/api/v1/audit', [
            'query' => $params,
        ]);
        return $row;
    }
}
