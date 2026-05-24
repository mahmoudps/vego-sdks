<?php

declare(strict_types=1);

namespace Vego\Iot\Laravel\Console\Commands;

use Illuminate\Console\Command;
use Vego\Iot\VegoClient;
use Vego\Iot\VegoException;

/**
 *   php artisan vego-iot:ping
 *
 * Cheapest possible smoke test: hits `/api/v1/healthz` and prints the
 * engine's reported status, version (if exposed), and the round-trip
 * latency. Returns exit code 0 only on a 2xx response so it slots into
 * cron + alerting (`vego-iot:ping || pager send`).
 */
final class VegoIotPing extends Command
{
    protected $signature = 'vego-iot:ping {--json : Emit a JSON object instead of a human-readable line}';
    protected $description = 'Ping the Vego IoT Engine and report status + round-trip time.';

    public function handle(VegoClient $vego): int
    {
        $start = microtime(true);
        try {
            $resp = $vego->health()->healthz();
        } catch (VegoException $e) {
            $elapsedMs = (int) round((microtime(true) - $start) * 1000);
            $payload = [
                'ok'         => false,
                'status'     => $e->status,
                'detail'     => $e->detail,
                'rtt_ms'     => $elapsedMs,
                'base_url'   => $vego->baseUrl,
            ];
            $this->emit($payload);
            return self::FAILURE;
        }
        $elapsedMs = (int) round((microtime(true) - $start) * 1000);

        $version = null;
        try {
            $status = $vego->status()->get();
            $engine = $status['engine'] ?? [];
            $version = is_array($engine) && isset($engine['version'])
                ? (string) $engine['version']
                : null;
        } catch (VegoException) {
            // /status may require admin scope — that's fine, just skip
            // the version field and report healthz alone.
        }

        $payload = [
            'ok'       => ($resp['status'] ?? null) === 'ok',
            'status'   => $resp['status'] ?? null,
            'version'  => $version,
            'rtt_ms'   => $elapsedMs,
            'base_url' => $vego->baseUrl,
        ];
        $this->emit($payload);
        return $payload['ok'] ? self::SUCCESS : self::FAILURE;
    }

    /**
     * @param array<string, mixed> $payload
     */
    private function emit(array $payload): void
    {
        if ($this->option('json')) {
            $this->line(json_encode($payload, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES));
            return;
        }
        $ok = $payload['ok'] ? 'OK' : 'FAIL';
        $line = sprintf(
            '[%s] %s — status=%s version=%s rtt=%dms',
            $ok,
            $payload['base_url'],
            $payload['status'] ?? '?',
            $payload['version'] ?? '?',
            $payload['rtt_ms'],
        );
        if ($payload['ok']) {
            $this->info($line);
        } else {
            $this->error($line);
            if (isset($payload['detail'])) {
                $this->line('  detail: ' . $payload['detail']);
            }
        }
    }
}
