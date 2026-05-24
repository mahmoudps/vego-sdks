<?php

declare(strict_types=1);

namespace Vego\Iot\Laravel\Console;

use Illuminate\Console\Command;
use Illuminate\Support\Facades\Event;
use Vego\Iot\Stream;
use Vego\Iot\VegoClient;

/**
 *   php artisan vego:listen [--kinds=location,alarm] [--device=<id>]
 *
 * Long-running daemon that subscribes to the engine's WebSocket feed
 * and (a) emits Laravel events (`Vego\Iot\Laravel\Events\VegoEventReceived`)
 * + (b) when config 'vego-iot.broadcast.enabled' is true, broadcasts on
 * the configured channel so Reverb / Pusher / Soketi can fan it out
 * to Laravel client apps.
 */
final class ListenCommand extends Command
{
    protected $signature = 'vego:listen
        {--kinds= : Comma-separated event kinds to filter (default: all)}
        {--device= : Restrict to one device id}
        {--max-attempts= : Stop after this many WebSocket connection attempts}
        {--backoff-ms= : Initial reconnect backoff in milliseconds}
        {--dns= : Override the ReactPHP DNS resolver IP}';

    protected $description = 'Subscribe to the Vego IoT WebSocket and fan events into Laravel.';

    public function handle(VegoClient $vego): int
    {
        if (!class_exists(Stream::class)) {
            $this->error('Vego\\Iot\\Stream not available — install ratchet/pawl.');
            return self::FAILURE;
        }

        $opts = [];
        if ($kinds = $this->option('kinds')) {
            $opts['kinds'] = array_map('trim', explode(',', (string) $kinds));
        }
        if ($device = $this->option('device')) {
            $opts['device_id'] = (string) $device;
        }
        if ($maxAttempts = $this->option('max-attempts')) {
            $opts['max_attempts'] = max(1, (int) $maxAttempts);
        }
        if ($backoffMs = $this->option('backoff-ms')) {
            $opts['backoff_ms'] = max(1, (int) $backoffMs);
        }
        $dns = $this->option('dns') ?: config('vego-iot.stream.dns');
        if ($dns) {
            $opts['dns'] = (string) $dns;
        }
        if ($vego->token() === null) {
            $this->error('Vego IoT token missing. Set VEGO_IOT_TOKEN or VEGO_IOT_API_KEY.');
            return self::FAILURE;
        }

        $broadcastEnabled = (bool) config('vego-iot.broadcast.enabled', false);
        $channel = (string) config('vego-iot.broadcast.channel', 'vego.events');
        $broadcastKinds = config('vego-iot.broadcast.kinds');
        $kindFilter = $opts['kinds'] ?? null;
        $deviceFilter = $opts['device_id'] ?? null;

        $stream = new Stream($vego, $opts);
        $stream->on(function (array $ev) use ($broadcastEnabled, $channel, $broadcastKinds, $kindFilter, $deviceFilter) {
            $kind = (string) ($ev['kind'] ?? 'unknown');
            if ($kindFilter !== null && !in_array($kind, $kindFilter, true)) {
                return;
            }
            if ($deviceFilter !== null && (string) ($ev['device_id'] ?? '') !== $deviceFilter) {
                return;
            }
            // Always fire a Laravel event so the host app can listen via
            // its EventServiceProvider without depending on broadcasting.
            Event::dispatch('vego.iot.' . $kind, [$ev]);

            if ($broadcastEnabled
                && ($broadcastKinds === null || in_array($kind, (array) $broadcastKinds, true))) {
                broadcast(new \Vego\Iot\Laravel\Events\VegoBroadcast($channel, $kind, $ev));
            }
        });

        $this->info('Listening on Vego IoT event stream — ^C to stop.');
        if (function_exists('pcntl_async_signals')) {
            pcntl_async_signals(true);
            pcntl_signal(SIGTERM, fn () => $stream->close());
            pcntl_signal(SIGINT, fn () => $stream->close());
        }
        $stream->run();
        return self::SUCCESS;
    }
}
