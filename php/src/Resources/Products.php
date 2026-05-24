<?php

declare(strict_types=1);

namespace Vego\Iot\Resources;

use Vego\Iot\VegoClient;
use Vego\Iot\VegoException;
use GuzzleHttp\Exception\ConnectException;
use GuzzleHttp\Exception\RequestException;

/**
 * `/products/*` — read-only product catalogue (RFC §13.2).
 *
 * Product docs are binary (PDFs and images) so the `doc()` helper
 * returns the raw bytes rather than going through the JSON pipeline.
 */
final class Products
{
    public function __construct(private readonly VegoClient $client) {}

    /**
     * GET /api/v1/products — catalogue + summary counts.
     *
     * @param array{company?:string,status_filter?:string} $params
     * @return array{data:list<array<string,mixed>>,meta:array<string,mixed>}
     */
    public function list(array $params = []): array
    {
        /** @var array{data:list<array<string,mixed>>,meta:array<string,mixed>} $row */
        $row = $this->client->request('GET', '/api/v1/products', [
            'query' => $params,
        ]);
        return $row;
    }

    /**
     * GET /api/v1/products/{slug} — one product.
     *
     * @return array<string,mixed>
     */
    public function get(string $slug): array
    {
        /** @var array<string,mixed> $row */
        $row = $this->client->request('GET', '/api/v1/products/' . rawurlencode($slug));
        return $row;
    }

    /**
     * GET /api/v1/products/{slug}/docs/{filename} — binary product doc.
     *
     * Returns the raw bytes (any MIME — typically PDF or PNG). Pipe to
     * `file_put_contents()` or stream straight to the browser.
     */
    public function doc(string $slug, string $filename): string
    {
        $path = sprintf(
            '/api/v1/products/%s/docs/%s',
            rawurlencode($slug),
            rawurlencode($filename),
        );
        $headers = ['Accept' => 'application/octet-stream'];
        if (($token = $this->client->token()) !== null) {
            $headers['Authorization'] = 'Bearer ' . $token;
        }
        $http = new \GuzzleHttp\Client([
            'base_uri' => $this->client->baseUrl,
            'http_errors' => false,
            'timeout' => 60.0,
        ]);
        try {
            $res = $http->request('GET', $path, ['headers' => $headers]);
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

    /** Browser-friendly URL builder (auth not appended; use a proxy). */
    public function docUrl(string $slug, string $filename): string
    {
        return sprintf(
            '%s/api/v1/products/%s/docs/%s',
            rtrim($this->client->baseUrl, '/'),
            rawurlencode($slug),
            rawurlencode($filename),
        );
    }
}
