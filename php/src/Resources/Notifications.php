<?php

declare(strict_types=1);

namespace Vego\Iot\Resources;

use Vego\Iot\VegoClient;

/**
 * `/notifications/*` — unified inbox feed (RFC §14 + §25.2).
 *
 * The legacy `ack($id)` writes a transient audit row; prefer
 * `persistentAck()` for durable client state.
 */
final class Notifications
{
    public function __construct(private readonly VegoClient $client) {}

    /**
     * GET /api/v1/notifications — merged alarm + insight feed.
     *
     * @param array{kind?:string,since?:string,unread_only?:bool,limit?:int} $params
     * @return array{data:list<array<string,mixed>>,meta:array<string,mixed>}
     */
    public function list(array $params = []): array
    {
        /** @var array{data:list<array<string,mixed>>,meta:array<string,mixed>} $row */
        $row = $this->client->request('GET', '/api/v1/notifications', [
            'query' => $params,
        ]);
        return $row;
    }

    /**
     * POST /api/v1/notifications/{id}/ack — legacy audit-row ack.
     *
     * @return array<string,mixed>
     */
    public function ack(string $id): array
    {
        /** @var array<string,mixed> $row */
        $row = $this->client->request(
            'POST',
            '/api/v1/notifications/' . rawurlencode($id) . '/ack',
        );
        return $row;
    }

    /**
     * POST /api/v1/notifications/persistent-ack — durable ack that
     * survives reloads. Idempotent.
     *
     * @param array{event_id:string,kind?:string,device_id?:?string} $body
     * @return array<string,mixed>
     */
    public function persistentAck(array $body): array
    {
        /** @var array<string,mixed> $row */
        $row = $this->client->request('POST', '/api/v1/notifications/persistent-ack', [
            'body' => $body,
        ]);
        return $row;
    }

    /**
     * POST /api/v1/notifications/{event_id}/dismiss — "seen and silence
     * forever" semantics.
     *
     * @return array<string,mixed>
     */
    public function dismiss(string $eventId): array
    {
        /** @var array<string,mixed> $row */
        $row = $this->client->request(
            'POST',
            '/api/v1/notifications/' . rawurlencode($eventId) . '/dismiss',
        );
        return $row;
    }

    /**
     * GET /api/v1/notifications/my-acks — caller's ack history.
     *
     * @param array{since?:string,limit?:int} $params
     * @return array{data:list<array<string,mixed>>,meta:array<string,mixed>}
     */
    public function myAcks(array $params = []): array
    {
        /** @var array{data:list<array<string,mixed>>,meta:array<string,mixed>} $row */
        $row = $this->client->request('GET', '/api/v1/notifications/my-acks', [
            'query' => $params,
        ]);
        return $row;
    }

    /**
     * GET /api/v1/notifications/unacked — feed minus the caller's
     * persistent ack set.
     *
     * @param array{kind?:string,since?:string,limit?:int} $params
     * @return array{data:list<array<string,mixed>>,meta:array<string,mixed>}
     */
    public function unacked(array $params = []): array
    {
        /** @var array{data:list<array<string,mixed>>,meta:array<string,mixed>} $row */
        $row = $this->client->request('GET', '/api/v1/notifications/unacked', [
            'query' => $params,
        ]);
        return $row;
    }
}
