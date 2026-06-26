<?php

declare(strict_types=1);

namespace Vego\Iot;

use GuzzleHttp\Client as GuzzleClient;
use GuzzleHttp\Exception\ConnectException;
use GuzzleHttp\Exception\RequestException;
use GuzzleHttp\Psr7\Utils;
use Psr\Http\Message\ResponseInterface;
use Ramsey\Uuid\Uuid;

/**
 * Top-level entry point. Wraps every documented `/api/v1/*` endpoint
 * behind a resource-scoped helper:
 *
 *   $vego = new VegoClient(['base_url' => '...']);
 *   $vego->auth()->login('admin@vego.sa', $pw);
 *   $devices = $vego->devices()->list(['vendor' => 'tbit']);
 *   $vego->commands()->dispatch($devices[0]['id'], ['name' => 'unlock']);
 *
 * Network errors raise `VegoException` with the HTTP status + the
 * server-side ``detail`` so callers can branch on 401 vs 502 etc.
 */
final class VegoClient
{
    public readonly string $baseUrl;
    private ?string $token;
    private readonly GuzzleClient $http;

    public function __construct(array $opts = [])
    {
        if (empty($opts['base_url'])) {
            throw new \InvalidArgumentException('VegoClient: base_url is required');
        }
        if (!empty($opts['token']) && !empty($opts['api_key'])) {
            throw new \InvalidArgumentException(
                'VegoClient: pass either `token` (JWT) or `api_key`, not both',
            );
        }
        $this->baseUrl = rtrim((string) $opts['base_url'], '/');
        // API keys ride the same Authorization: Bearer header — the engine
        // discriminates by the `vego_iot_` prefix. We accept either, and
        // store whichever was provided as the active token.
        $this->token = $opts['token'] ?? $opts['api_key'] ?? null;
        $this->http = $opts['http'] ?? new GuzzleClient([
            'base_uri' => $this->baseUrl,
            'timeout' => $opts['timeout'] ?? 15.0,
            'http_errors' => false,        // we handle non-2xx manually
            'headers' => ['Accept' => 'application/json'],
        ]);
    }

    public function token(): ?string { return $this->token; }
    public function setToken(?string $token): void { $this->token = $token; }

    public function auth(): Resources\AuthResource { return new Resources\AuthResource($this); }
    public function devices(): Resources\DevicesResource { return new Resources\DevicesResource($this); }
    public function commands(): Resources\CommandsResource { return new Resources\CommandsResource($this); }
    public function events(): Resources\EventsResource { return new Resources\EventsResource($this); }
    public function vendors(): Resources\VendorsResource { return new Resources\VendorsResource($this); }
    public function health(): Resources\HealthResource { return new Resources\HealthResource($this); }
    public function ota(): Resources\OtaResource { return new Resources\OtaResource($this); }
    public function otaCampaigns(): Resources\OtaCampaigns { return new Resources\OtaCampaigns($this); }
    public function simulators(): Resources\SimulatorsResource { return new Resources\SimulatorsResource($this); }
    public function status(): Resources\StatusResource { return new Resources\StatusResource($this); }
    public function admin(): Resources\AdminResource { return new Resources\AdminResource($this); }
    public function audit(): Resources\Audit { return new Resources\Audit($this); }
    public function geofences(): Resources\Geofences { return new Resources\Geofences($this); }
    public function maintenance(): Resources\Maintenance { return new Resources\Maintenance($this); }
    public function me(): Resources\Me { return new Resources\Me($this); }
    public function notifications(): Resources\Notifications { return new Resources\Notifications($this); }
    public function operators(): Resources\Operators { return new Resources\Operators($this); }
    public function products(): Resources\Products { return new Resources\Products($this); }
    public function reports(): Resources\Reports { return new Resources\Reports($this); }
    public function tenants(): Resources\Tenants { return new Resources\Tenants($this); }

    /**
     * Low-level request helper — escape hatch for endpoints the SDK hasn't
     * wrapped yet. Returns the decoded JSON body or raises VegoException.
     *
     * @param array<string,mixed> $opts {query, body, headers}
     */
    public function request(string $method, string $path, array $opts = []): mixed
    {
        $headers = $opts['headers'] ?? [];
        if ($this->token) {
            $headers['Authorization'] = 'Bearer ' . $this->token;
        }
        $guzzleOpts = [
            'query' => $opts['query'] ?? [],
            'headers' => $headers,
        ];

        if (array_key_exists('multipart', $opts)) {
            // Guzzle handles the boundary + Content-Type itself; do NOT
            // pre-set Content-Type or it breaks multipart parsing.
            $guzzleOpts['multipart'] = $opts['multipart'];
        } elseif (array_key_exists('body', $opts)) {
            $headers['Content-Type'] = 'application/json';
            $guzzleOpts['headers'] = $headers;
            $guzzleOpts['body'] = json_encode($opts['body'], JSON_THROW_ON_ERROR);
        }

        try {
            $res = $this->http->request($method, $path, $guzzleOpts);
        } catch (ConnectException | RequestException $e) {
            throw new VegoException(0, $e->getMessage(), null);
        }
        return $this->decode($res);
    }

    public function decode(ResponseInterface $res): mixed
    {
        $status = $res->getStatusCode();
        if ($status === 204) {
            return null;
        }
        $raw = (string) $res->getBody();
        $isJson = str_contains((string) $res->getHeaderLine('content-type'), 'json');
        $data = $isJson ? json_decode($raw, true, flags: JSON_THROW_ON_ERROR) : $raw;
        if ($status < 200 || $status >= 300) {
            $detail = $this->errorDetail($data, $res->getReasonPhrase());
            throw new VegoException($status, $detail, $data);
        }
        return $data;
    }

    private function errorDetail(mixed $data, string $fallback): string
    {
        if (!is_array($data)) {
            return $fallback;
        }
        if (isset($data['detail']) && is_string($data['detail'])) {
            return $data['detail'];
        }
        if (isset($data['detail']) && is_array($data['detail'])) {
            foreach (['message', 'error'] as $key) {
                if (isset($data['detail'][$key]) && is_string($data['detail'][$key])) {
                    return $data['detail'][$key];
                }
            }
        }
        foreach (['message', 'error'] as $key) {
            if (isset($data[$key]) && is_string($data[$key])) {
                return $data[$key];
            }
        }
        return $fallback;
    }

    /** Generate a UUIDv4 — used by CommandsResource::dispatch for idempotency. */
    public static function uuid(): string
    {
        return Uuid::uuid4()->toString();
    }
}
