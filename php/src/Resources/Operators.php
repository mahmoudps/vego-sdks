<?php

declare(strict_types=1);

namespace Vego\Iot\Resources;

use Vego\Iot\VegoClient;

/**
 * `/operators/*` — admin user management (RFC §13.2).
 */
final class Operators
{
    public function __construct(private readonly VegoClient $client) {}

    /**
     * GET /api/v1/operators — list every operator on the tenant.
     *
     * @return list<array<string,mixed>>
     */
    public function list(): array
    {
        /** @var array{data:list<array<string,mixed>>} $res */
        $res = $this->client->request('GET', '/api/v1/operators');
        return $res['data'] ?? [];
    }

    /**
     * POST /api/v1/operators/invite — provision a new operator and mail
     * them the temp password.
     *
     * @param array{email:string,role:string,full_name?:string,locale?:string} $body
     * @return array<string,mixed>
     */
    public function invite(array $body): array
    {
        /** @var array<string,mixed> $row */
        $row = $this->client->request('POST', '/api/v1/operators/invite', [
            'body' => $body,
        ]);
        return $row;
    }

    /**
     * PATCH /api/v1/operators/{id} — change role / display name / locale.
     *
     * @param array<string,mixed> $patch
     * @return array<string,mixed>
     */
    public function patch(string $id, array $patch): array
    {
        /** @var array<string,mixed> $row */
        $row = $this->client->request(
            'PATCH',
            '/api/v1/operators/' . rawurlencode($id),
            ['body' => $patch],
        );
        return $row;
    }

    /**
     * DELETE /api/v1/operators/{id} — hard-revoke. Sessions drop.
     *
     * @return array<string,mixed>
     */
    public function delete(string $id): array
    {
        /** @var array<string,mixed>|null $row */
        $row = $this->client->request('DELETE', '/api/v1/operators/' . rawurlencode($id));
        return $row ?? ['status' => 'deleted'];
    }
}
