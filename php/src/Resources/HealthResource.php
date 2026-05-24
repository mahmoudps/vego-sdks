<?php

declare(strict_types=1);

namespace Vego\Iot\Resources;

use Vego\Iot\VegoClient;

final class HealthResource
{
    public function __construct(private readonly VegoClient $client) {}

    /** @return array{status:string} */
    public function healthz(): array
    {
        /** @var array{status:string} $r */
        $r = $this->client->request('GET', '/api/v1/healthz');
        return $r;
    }

    /** @return array{status:string} */
    public function readyz(): array
    {
        /** @var array{status:string} $r */
        $r = $this->client->request('GET', '/api/v1/readyz');
        return $r;
    }

    /** @return array<string,mixed> */
    public function status(): array
    {
        /** @var array<string,mixed> $r */
        $r = $this->client->request('GET', '/api/v1/status');
        return $r;
    }
}
