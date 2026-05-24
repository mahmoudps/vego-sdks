<?php

declare(strict_types=1);

namespace Vego\Iot\Resources;

use Vego\Iot\VegoClient;

/**
 * `/ota/campaigns/*` — wave-based OTA rollout orchestration (RFC §30).
 *
 * Lifecycle: `draft → running ⇄ paused → completed | aborted`, plus
 * `rollback` to flip every completed device back to the previous fw.
 */
final class OtaCampaigns
{
    public function __construct(private readonly VegoClient $client) {}

    /**
     * GET /api/v1/ota/campaigns — list, optionally filtered by status.
     *
     * @param array{status_filter?:string} $params
     * @return list<array<string,mixed>>
     */
    public function list(array $params = []): array
    {
        /** @var array{data:list<array<string,mixed>>} $res */
        $res = $this->client->request('GET', '/api/v1/ota/campaigns', [
            'query' => $params,
        ]);
        return $res['data'] ?? [];
    }

    /**
     * POST /api/v1/ota/campaigns — draft a new campaign.
     *
     * @param array{name:string,firmware_image_id:string,target_filter?:array<string,mixed>,rollout_policy?:array<string,mixed>} $body
     * @return array<string,mixed>
     */
    public function create(array $body): array
    {
        /** @var array<string,mixed> $row */
        $row = $this->client->request('POST', '/api/v1/ota/campaigns', [
            'body' => $body,
        ]);
        return $row;
    }

    /**
     * GET /api/v1/ota/campaigns/{id} — one campaign.
     *
     * @return array<string,mixed>
     */
    public function get(string $id): array
    {
        /** @var array<string,mixed> $row */
        $row = $this->client->request('GET', '/api/v1/ota/campaigns/' . rawurlencode($id));
        return $row;
    }

    /**
     * GET /api/v1/ota/campaigns/{id}/devices — per-device rollout state.
     *
     * @return list<array<string,mixed>>
     */
    public function devices(string $id): array
    {
        /** @var array{data:list<array<string,mixed>>} $res */
        $res = $this->client->request(
            'GET',
            '/api/v1/ota/campaigns/' . rawurlencode($id) . '/devices',
        );
        return $res['data'] ?? [];
    }

    /** @return array<string,mixed> */
    public function start(string $id): array
    {
        return $this->lifecycle($id, 'start');
    }

    /** @return array<string,mixed> */
    public function pause(string $id): array
    {
        return $this->lifecycle($id, 'pause');
    }

    /** @return array<string,mixed> */
    public function resume(string $id): array
    {
        return $this->lifecycle($id, 'resume');
    }

    /** @return array<string,mixed> */
    public function abort(string $id): array
    {
        return $this->lifecycle($id, 'abort');
    }

    /** @return array<string,mixed> */
    public function rollback(string $id): array
    {
        return $this->lifecycle($id, 'rollback');
    }

    /** @return array<string,mixed> */
    private function lifecycle(string $id, string $action): array
    {
        /** @var array<string,mixed> $row */
        $row = $this->client->request(
            'POST',
            '/api/v1/ota/campaigns/' . rawurlencode($id) . '/' . $action,
        );
        return $row;
    }
}
