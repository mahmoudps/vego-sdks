<?php

declare(strict_types=1);

namespace Vego\Iot\Resources;

use Vego\Iot\VegoClient;
use Vego\Iot\VegoException;
use GuzzleHttp\Exception\ConnectException;
use GuzzleHttp\Exception\RequestException;

/**
 * `/reports/*` — fleet + commercial reports (RFC §13.2).
 *
 * `.json` returns ``{ data: [...] }`` for programmatic use. `.csv`
 * bypasses the JSON-aware request pipeline because the engine returns
 * `text/csv` — we read the raw body so callers can stream it to disk.
 */
final class Reports
{
    public function __construct(private readonly VegoClient $client) {}

    /**
     * GET /api/v1/reports — catalogue of available reports.
     *
     * @return list<array<string,mixed>>
     */
    public function list(): array
    {
        /** @var array{data:list<array<string,mixed>>} $res */
        $res = $this->client->request('GET', '/api/v1/reports');
        return $res['data'] ?? [];
    }

    /**
     * GET /api/v1/reports/{id}.json — JSON dump for a report.
     *
     * @param array<string,mixed> $params Report-specific query inputs.
     * @return array<string,mixed>
     */
    public function runJson(string $id, array $params = []): array
    {
        /** @var array<string,mixed> $row */
        $row = $this->client->request(
            'GET',
            '/api/v1/reports/' . rawurlencode($id) . '.json',
            ['query' => $params],
        );
        return $row;
    }

    /**
     * GET /api/v1/reports/{id}.csv — raw CSV body as a string.
     *
     * The CSV endpoint returns `text/csv`, NOT JSON, so we read the
     * raw body bypassing `VegoClient::decode`'s JSON path. Pipe the
     * return value to `file_put_contents()` to persist.
     *
     * @param array<string,mixed> $params
     */
    public function runCsv(string $id, array $params = []): string
    {
        $path = '/api/v1/reports/' . rawurlencode($id) . '.csv';
        $headers = ['Accept' => 'text/csv'];
        if (($token = $this->client->token()) !== null) {
            $headers['Authorization'] = 'Bearer ' . $token;
        }
        // Build the request via the underlying Guzzle client we exposed
        // implicitly through `VegoClient::request`'s docs — we re-do the
        // request because we need the raw body, not JSON.
        $http = new \GuzzleHttp\Client([
            'base_uri' => $this->client->baseUrl,
            'http_errors' => false,
            'timeout' => 30.0,
        ]);
        try {
            $res = $http->request('GET', $path, [
                'query' => $params,
                'headers' => $headers,
            ]);
        } catch (ConnectException | RequestException $e) {
            throw new VegoException(0, $e->getMessage(), null);
        }
        $status = $res->getStatusCode();
        $body = (string) $res->getBody();
        if ($status < 200 || $status >= 300) {
            throw new VegoException($status, $res->getReasonPhrase(), $body);
        }
        return $body;
    }
}
