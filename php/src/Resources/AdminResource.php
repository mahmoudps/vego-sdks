<?php

declare(strict_types=1);

namespace Vego\Iot\Resources;

use Vego\Iot\VegoClient;

/**
 * Admin-only surface. Every method requires an admin role (JWT
 * `role: "admin"`) or an API key with the matching admin scope.
 *
 * The resource is split into three sub-namespaces — `apiKeys`,
 * `webhooks`, and `services` — exposed as public sub-objects so call
 * sites read naturally:
 *
 *   $vego->admin()->apiKeys()->create(name: 'mobile-app', scopes: ['events:read']);
 *   $vego->admin()->webhooks()->list();
 *   $vego->admin()->services()->mqttReconnect();
 */
final class AdminResource
{
    public readonly ApiKeysSubResource $apiKeysSub;
    public readonly WebhooksSubResource $webhooksSub;
    public readonly ServicesSubResource $servicesSub;

    public function __construct(private readonly VegoClient $client)
    {
        $this->apiKeysSub  = new ApiKeysSubResource($client);
        $this->webhooksSub = new WebhooksSubResource($client);
        $this->servicesSub = new ServicesSubResource($client);
    }

    public function apiKeys(): ApiKeysSubResource { return $this->apiKeysSub; }
    public function webhooks(): WebhooksSubResource { return $this->webhooksSub; }
    public function services(): ServicesSubResource { return $this->servicesSub; }
}

final class ApiKeysSubResource
{
    public function __construct(private readonly VegoClient $client) {}

    /**
     * Mint a new API key. Either pass `$role` (one of the curated preset
     * names from `scopes()` / `roles()`) for a vetted bundle, or pass
     * `$scopes` directly for hand-picked permissions. Both can be
     * combined — the union is granted with no duplicates.
     *
     * The full `vego_iot_…` token is in the response **only at creation
     * time**; persist it immediately.
     *
     * @param list<string> $scopes
     * @return array<string,mixed>
     */
    public function create(
        string $name,
        ?string $role = null,
        array $scopes = [],
        ?string $expiresAt = null,
    ): array {
        $body = ['name' => $name];
        if ($role !== null)         $body['role']   = $role;
        if (!empty($scopes))        $body['scopes'] = $scopes;
        if ($expiresAt !== null)    $body['expires_at'] = $expiresAt;
        /** @var array<string,mixed> $row */
        $row = $this->client->request('POST', '/api/v1/admin/api-keys', ['body' => $body]);
        return $row;
    }

    /** @return list<array<string,mixed>> */
    public function list(): array
    {
        /** @var list<array<string,mixed>> $rows */
        $rows = $this->client->request('GET', '/api/v1/admin/api-keys');
        return $rows;
    }

    /** Revoke a key — cache invalidated immediately. @return array<string,mixed> */
    public function revoke(string $id): array
    {
        /** @var array<string,mixed> $row */
        $row = $this->client->request('DELETE', '/api/v1/admin/api-keys/' . rawurlencode($id));
        return $row;
    }

    /** @return list<string> */
    public function scopes(): array
    {
        /** @var list<string> $list */
        $list = $this->client->request('GET', '/api/v1/admin/api-keys/scopes');
        return $list;
    }

    /**
     * Role presets the SPA picker uses.
     *
     * @return list<array{key:string, label:string, description:string, scopes:list<string>}>
     */
    public function roles(): array
    {
        /** @var list<array{key:string, label:string, description:string, scopes:list<string>}> $rows */
        $rows = $this->client->request('GET', '/api/v1/admin/api-keys/roles');
        return $rows;
    }

    /**
     * Permission groups (scopes organised by resource).
     *
     * @return list<array{key:string, label:string, scopes:list<string>}>
     */
    public function permissions(): array
    {
        /** @var list<array{key:string, label:string, scopes:list<string>}> $rows */
        $rows = $this->client->request('GET', '/api/v1/admin/api-keys/permissions');
        return $rows;
    }
}

final class WebhooksSubResource
{
    public function __construct(private readonly VegoClient $client) {}

    /**
     * Add a webhook destination. URL must be a publicly-reachable HTTPS
     * endpoint — private / loopback / link-local URLs are rejected
     * server-side. Each delivery is HMAC-SHA256 signed via the per-webhook
     * `secret` (auto-generated if you omit it) in the `X-Vego-Signature`
     * header.
     *
     * @param list<string> $eventFilter Empty = receive every event kind.
     * @return array<string,mixed>
     */
    public function create(
        string $name,
        string $url,
        array $eventFilter = [],
        ?string $secret = null,
        bool $active = true,
    ): array {
        $body = [
            'name' => $name,
            'url' => $url,
            'event_filter' => $eventFilter,
            'active' => $active,
        ];
        if ($secret !== null) {
            $body['secret'] = $secret;
        }
        /** @var array<string,mixed> $row */
        $row = $this->client->request('POST', '/api/v1/admin/webhooks', ['body' => $body]);
        return $row;
    }

    /** @return list<array<string,mixed>> */
    public function list(): array
    {
        /** @var list<array<string,mixed>> $rows */
        $rows = $this->client->request('GET', '/api/v1/admin/webhooks');
        return $rows;
    }

    /**
     * @param array<string,mixed> $patch
     * @return array<string,mixed>
     */
    public function update(string $id, array $patch): array
    {
        /** @var array<string,mixed> $row */
        $row = $this->client->request('PATCH', '/api/v1/admin/webhooks/' . rawurlencode($id), ['body' => $patch]);
        return $row;
    }

    public function delete(string $id): void
    {
        $this->client->request('DELETE', '/api/v1/admin/webhooks/' . rawurlencode($id));
    }

    /**
     * @param array{since?:string, webhook_id?:string, min_attempt?:int, limit?:int} $query
     * @return list<array<string,mixed>>
     */
    public function deliveries(array $query = []): array
    {
        /** @var list<array<string,mixed>> $rows */
        $rows = $this->client->request('GET', '/api/v1/admin/webhooks/deliveries', ['query' => $query]);
        return $rows;
    }
}

final class ServicesSubResource
{
    public function __construct(private readonly VegoClient $client) {}

    /** Drop + reconnect the engine's MQTT bridge. @return array<string,mixed> */
    public function mqttReconnect(): array
    {
        /** @var array<string,mixed> $row */
        $row = $this->client->request('POST', '/api/v1/admin/services/mqtt/reconnect');
        return $row;
    }

    /** Re-discover vendor adapters via entry points + local fallback. @return array<string,mixed> */
    public function pluginsReload(): array
    {
        /** @var array<string,mixed> $row */
        $row = $this->client->request('POST', '/api/v1/admin/services/plugins/reload');
        return $row;
    }

    /** Drop in-memory caches (API-key cache, schema cache). @return array<string,mixed> */
    public function cacheClear(): array
    {
        /** @var array<string,mixed> $row */
        $row = $this->client->request('POST', '/api/v1/admin/services/cache/clear');
        return $row;
    }

    /** Flush queued webhook deliveries. @return array<string,mixed> */
    public function webhooksFlush(): array
    {
        /** @var array<string,mixed> $row */
        $row = $this->client->request('POST', '/api/v1/admin/services/webhooks/flush');
        return $row;
    }
}
