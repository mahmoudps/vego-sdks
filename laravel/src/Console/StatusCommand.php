<?php

declare(strict_types=1);

namespace Vego\Iot\Laravel\Console;

use Illuminate\Console\Command;
use Vego\Iot\VegoClient;
use Vego\Iot\VegoException;

/**
 *   php artisan vego:status [--json]
 *
 * Quick health dump — engine uptime, loaded adapters, datastore + protocol
 * readiness. Pair with cron + alerting (e.g. `|| pager send`) for a
 * cheap "is the IoT engine healthy?" probe from any Laravel host.
 */
final class StatusCommand extends Command
{
    protected $signature = 'vego:status {--json : Emit raw JSON instead of a formatted table}';
    protected $description = 'Print Vego IoT Engine subsystem status.';

    public function handle(VegoClient $vego): int
    {
        try {
            $status = $vego->status()->get();
        } catch (VegoException $e) {
            $this->error("Vego API error {$e->status}: {$e->detail}");
            return self::FAILURE;
        }

        if ($this->option('json')) {
            $this->line(json_encode($status, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES));
            return self::SUCCESS;
        }

        $engine = $status['engine'] ?? [];
        $this->line("Engine:    " . ($engine['version'] ?? '?'));
        $this->line("Uptime:    " . ($engine['uptime_sec'] ?? '?') . 's');
        $this->line('MQTT bridge: ' . ($status['mqtt_bridge_state'] ?? '?'));
        $this->newLine();

        foreach (['adapters', 'datastores', 'protocols'] as $section) {
            $items = $status[$section] ?? [];
            if (empty($items)) continue;
            $this->info(strtoupper($section));
            foreach ($items as $name => $row) {
                $up = is_array($row) ? ($row['up'] ?? null) : null;
                $label = is_string($name) ? $name : (is_array($row) ? ($row['name'] ?? '?') : '?');
                $marker = $up === true ? '✓' : ($up === false ? '✗' : '?');
                $this->line("  {$marker} {$label}");
            }
            $this->newLine();
        }
        return self::SUCCESS;
    }
}
