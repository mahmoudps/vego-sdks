<?php

declare(strict_types=1);

namespace Vego\Iot\Resources;

use Vego\Iot\VegoClient;

final class EventsResource
{
    public function __construct(private readonly VegoClient $client) {}

    /**
     * Time-bounded query against the events hypertable.
     *
     * @param array{device_id?:string, kind?:string, since?:string, until?:string, limit?:int, offset?:int} $query
     * @return list<array<string,mixed>>
     */
    public function query(array $query = []): array
    {
        /** @var list<array<string,mixed>> $events */
        $events = $this->client->request('GET', '/api/v1/events', ['query' => $query]);
        return $events;
    }
}
