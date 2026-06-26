<?php

declare(strict_types=1);

namespace Vego\Iot\Laravel\Console;

use Illuminate\Console\Command;
use Vego\Iot\VegoClient;
use Vego\Iot\VegoException;

/**
 *   php artisan vego:dispatch <device-id> <command-name> [--param=key=value]...
 *
 * Quick CLI for ops + on-call. Examples:
 *
 *   php artisan vego:dispatch 8a3f-...  unlock --param=user_id=42
 *   php artisan vego:dispatch 8a3f-...  voice_prompt --param=voice_id=welcome
 *   php artisan vego:dispatch 8a3f-...  set_led --param=head_light=on --param=rear_light=off
 *   php artisan vego:dispatch 8a3f-...  force_unlock --param=reason="stuck rental"
 */
final class DispatchCommand extends Command
{
    protected $signature = 'vego:dispatch
        {device : Device UUID or IMEI}
        {name : Canonical command name (e.g. unlock, lock, locate, voice_prompt, ...)}
        {--param=* : Repeatable key=value parameters for the command}
        {--transport= : Force a transport (tcp, tcp_binary, mqtt, ble)}
        {--skip-matrix-check : Rely only on API enforcement instead of SDK preflight}';

    protected $description = 'Dispatch a canonical command to a Vego IoT device.';

    public function handle(VegoClient $vego): int
    {
        $device = (string) $this->argument('device');
        $name = (string) $this->argument('name');

        // Resolve IMEI → UUID transparently so operators can paste either.
        if (!preg_match('/^[0-9a-fA-F-]{32,36}$/', $device)) {
            $matches = $vego->devices()->list(['imei' => $device]);
            if (empty($matches)) {
                $this->error("No device found with IMEI {$device}");
                return self::FAILURE;
            }
            $device = (string) $matches[0]['id'];
            $this->line("Resolved IMEI → device {$device}");
        }

        $command = ['name' => $name];
        foreach ((array) $this->option('param') as $kv) {
            [$key, $val] = array_pad(explode('=', (string) $kv, 2), 2, '');
            // Best-effort parse — try as int/bool, fall back to string. For
            // dict-shaped params like `values=PULSE=120,MAXECUSPEED=25` we
            // accept the legacy "a=b,c=d" mini-syntax.
            if (str_contains($val, ',') && str_contains($val, '=')) {
                $pairs = [];
                foreach (explode(',', $val) as $pair) {
                    [$k, $v] = array_pad(explode('=', trim($pair), 2), 2, '');
                    $pairs[$k] = $v;
                }
                $command[$key] = $pairs;
            } elseif (is_numeric($val)) {
                $command[$key] = str_contains($val, '.') ? (float) $val : (int) $val;
            } elseif (in_array(strtolower($val), ['true', 'false'], true)) {
                $command[$key] = strtolower($val) === 'true';
            } else {
                $command[$key] = $val;
            }
        }

        try {
            if (!$this->option('skip-matrix-check')) {
                $matrix = $vego->commands()->matrix(deviceId: $device);
                if (!$vego->commands()->supportsCommand($matrix['data'] ?? [], $name)) {
                    $supported = array_map(
                        static fn (mixed $row): string => is_array($row) ? (string) ($row['name'] ?? '') : '',
                        $matrix['data'] ?? [],
                    );
                    $supported = array_values(array_filter($supported));
                    $this->error("Command {$name} is not supported by this device/product matrix.");
                    if (!empty($supported)) {
                        $this->line('Supported commands: ' . implode(', ', $supported));
                    }
                    return self::FAILURE;
                }
            }
            $ack = $vego->commands()->dispatch($device, $command, $this->option('transport') ?: null);
        } catch (VegoException $e) {
            $this->error("API error {$e->status}: {$e->detail}");
            return self::FAILURE;
        }
        $this->line(json_encode($ack, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES));
        return ($ack['code'] ?? 0) >= 200 && ($ack['code'] ?? 0) < 300
            ? self::SUCCESS
            : self::FAILURE;
    }
}
