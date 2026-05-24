<?php

declare(strict_types=1);

namespace Vego\Iot\Resources;

use Vego\Iot\VegoClient;

/**
 * `/tenants/*` — admin tenant management (RFC §16).
 */
final class Tenants
{
    public function __construct(private readonly VegoClient $client) {}

    /**
     * GET /api/v1/tenants — every tenant the caller can see.
     *
     * @return list<array<string,mixed>>
     */
    public function list(): array
    {
        /** @var array{data:list<array<string,mixed>>} $res */
        $res = $this->client->request('GET', '/api/v1/tenants');
        return $res['data'] ?? [];
    }

    /**
     * GET /api/v1/tenants/{slug} — tenant detail.
     *
     * @return array<string,mixed>
     */
    public function get(string $slug): array
    {
        /** @var array<string,mixed> $row */
        $row = $this->client->request('GET', '/api/v1/tenants/' . rawurlencode($slug));
        return $row;
    }

    /**
     * PATCH /api/v1/tenants/{slug} — adjust quotas (only mutable field).
     *
     * @param array{quota:array<string,int|float>} $body
     * @return array<string,mixed>
     */
    public function patch(string $slug, array $body): array
    {
        /** @var array<string,mixed> $row */
        $row = $this->client->request(
            'PATCH',
            '/api/v1/tenants/' . rawurlencode($slug),
            ['body' => $body],
        );
        return $row;
    }
}
