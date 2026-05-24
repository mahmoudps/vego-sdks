<?php

declare(strict_types=1);

namespace Vego\Iot\Resources;

use Vego\Iot\VegoClient;

final class StatusResource
{
    public function __construct(private readonly VegoClient $client) {}

    /** @return array<string,mixed> */
    public function get(): array
    {
        /** @var array<string,mixed> $r */
        $r = $this->client->request('GET', '/api/v1/status');
        return $r;
    }
}
