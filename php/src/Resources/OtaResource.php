<?php

declare(strict_types=1);

namespace Vego\Iot\Resources;

use Vego\Iot\VegoClient;

final class OtaResource
{
    public function __construct(private readonly VegoClient $client) {}

    /** @return list<array<string,mixed>> */
    public function list(): array
    {
        /** @var list<array<string,mixed>> $rows */
        $rows = $this->client->request('GET', '/api/v1/ota/firmware');
        return $rows;
    }

    /**
     * Upload a firmware blob. Accepts a file path or an open resource.
     * Body cap is 64 MiB server-side; larger uploads are rejected.
     *
     * @param string|resource $file Path or stream
     * @return array<string,mixed>
     */
    public function upload(
        string $vendor,
        string $hardwareType,
        string $version,
        $file,
        ?string $filename = null,
        ?string $notes = null,
    ): array {
        if (is_resource($file)) {
            $contents = $file;
        } else {
            $contents = fopen($file, 'rb');
            if ($contents === false) {
                throw new \RuntimeException("Cannot open {$file} for reading");
            }
        }
        $multipart = [
            ['name' => 'vendor',        'contents' => $vendor],
            ['name' => 'hardware_type', 'contents' => $hardwareType],
            ['name' => 'version',       'contents' => $version],
            [
                'name' => 'file',
                'contents' => $contents,
                'filename' => $filename ?? basename(is_string($file) ? $file : "{$vendor}-{$version}.bin"),
            ],
        ];
        if ($notes !== null) {
            $multipart[] = ['name' => 'notes', 'contents' => $notes];
        }
        /** @var array<string,mixed> $row */
        $row = $this->client->request('POST', '/api/v1/ota/firmware', [
            'multipart' => $multipart,
        ]);
        return $row;
    }

    /** @return list<array<string,mixed>> */
    public function jobs(): array
    {
        /** @var list<array<string,mixed>> $rows */
        $rows = $this->client->request('GET', '/api/v1/ota/jobs');
        return $rows;
    }
}
