<?php

declare(strict_types=1);

namespace Vego\Iot\Resources;

use Vego\Iot\VegoClient;

final class SimulatorsResource
{
    public function __construct(private readonly VegoClient $client) {}

    /** @return list<array<string,mixed>> */
    public function list(): array
    {
        /** @var list<array<string,mixed>> $rows */
        $rows = $this->client->request('GET', '/api/v1/simulators');
        return $rows;
    }

    /**
     * Spawn one or more virtual devices that connect to the engine over
     * the real wire protocol. Used by ops + tests; never in production
     * customer code paths.
     *
     * @param array{vendor?:string, transport?:string, kind?:string, count?:int, bbox?:array, scenario?:string} $req
     * @return array<string,mixed>
     */
    public function spawn(array $req): array
    {
        /** @var array<string,mixed> $row */
        $row = $this->client->request('POST', '/api/v1/simulators/spawn', ['body' => $req]);
        return $row;
    }

    /** @return array<string,mixed> */
    public function stop(string $id): array
    {
        /** @var array<string,mixed> $row */
        $row = $this->client->request('DELETE', '/api/v1/simulators/' . rawurlencode($id));
        return $row;
    }
}
